use super::*;
use std::{cell::Cell, mem::size_of};
use windows_sys::Win32::{
    Graphics::Dwm::*,
    UI::{Accessibility::{HIGHCONTRASTW, HCF_HIGHCONTRASTON}, Controls::*},
};

// The host owns input, capture, pinning and the optional DWM material. A
// no-redirection host cannot reliably present a layered *child* on all GPUs.
// Present an owned, non-activating popup in screen coordinates instead.
thread_local! {
    static LAYER: Cell<HWND> = const { Cell::new(null_mut()) };
    // Coverage does not depend on opacity, quota percentage or hover.
    static LAST_MASK: RefCell<Option<CachedMask>> = const { RefCell::new(None) };
    static TOOL: Cell<HWND> = const { Cell::new(null_mut()) };
    static MATERIAL: Cell<Option<(bool,bool)>> = const { Cell::new(None) };
    static PRESENTED: Cell<bool> = const { Cell::new(false) };
}
static ALLOWED: AtomicBool = AtomicBool::new(true);
static CONTRAST: AtomicBool = AtomicBool::new(false);
static LAYER_FAILED: AtomicBool = AtomicBool::new(false);

pub(super) fn allows_transparency() -> bool {
    ALLOWED.load(SeqCst) && !LAYER_FAILED.load(SeqCst)
}

pub(super) unsafe fn preferences() {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let enabled = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|k| k.get_value::<u32, _>("EnableTransparency"))
        .unwrap_or(1) != 0;
    let mut contrast = HIGHCONTRASTW {
        cbSize: size_of::<HIGHCONTRASTW>() as u32,
        ..Default::default()
    };
    let forced = SystemParametersInfoW(
        SPI_GETHIGHCONTRAST, contrast.cbSize, (&mut contrast as *mut HIGHCONTRASTW).cast(), 0,
    ) != 0 && contrast.dwFlags & HCF_HIGHCONTRASTON != 0;
    let mut dwm = 0;
    let supported = DwmIsCompositionEnabled(&mut dwm) >= 0 && dwm != 0;
    CONTRAST.store(forced, SeqCst);
    ALLOWED.store(enabled && supported && !forced, SeqCst);
    MATERIAL.set(None);
}

unsafe fn fallback(hwnd: HWND) {
    if let Some(app) = APP.get() {
        log_test(app, &format!("layer fallback (Win32 {})", GetLastError()));
    }
    LAYER_FAILED.store(true, SeqCst);
    let child = LAYER.replace(null_mut());
    if !child.is_null() {
        DestroyWindow(child);
    }
    let style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    SetWindowLongW(hwnd, GWL_EXSTYLE, (style & !WS_EX_NOREDIRECTIONBITMAP) as i32);
    SetWindowPos(hwnd, null_mut(), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER | SWP_FRAMECHANGED);
    InvalidateRect(hwnd, null(), 0);
}

pub(super) unsafe fn install(hwnd: HWND) {
    preferences();
    let layer = CreateWindowExW(
        WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
        windows_sys::core::w!("STATIC"), null(),
        WS_POPUP | WS_DISABLED, 0, 0, 1, 1, hwnd, null_mut(), null_mut(), null(),
    );
    LAYER.set(layer);
    if layer.is_null() {
        fallback(hwnd);
    }
    let tip = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_NOACTIVATE, TOOLTIPS_CLASSW, null(),
        WS_POPUP | TTS_ALWAYSTIP | TTS_NOPREFIX, 0, 0, 0, 0, hwnd, null_mut(), null_mut(), null(),
    );
    if !tip.is_null() {
        let mut tool = TTTOOLINFOW {
            cbSize: size_of::<TTTOOLINFOW>() as u32,
            uFlags: TTF_SUBCLASS, hwnd, uId: 1,
            ..Default::default()
        };
        SendMessageW(tip, TTM_ADDTOOLW, 0, (&mut tool as *mut TTTOOLINFOW) as isize);
        TOOL.set(tip);
    }
}

// No asynchronous follow-up: move the surface in the same window-position
// notification as its input host, including across negative monitor origins.
pub(super) unsafe fn sync_position(hwnd: HWND) {
    let layer = LAYER.get();
    if layer.is_null() || !PRESENTED.get() { return; }
    let shown = IsWindowVisible(layer) != 0;
    if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
        if shown { ShowWindow(layer, SW_HIDE); }
        return;
    }
    let mut owner = RECT::default();
    let mut face = RECT::default();
    if GetWindowRect(hwnd, &mut owner) == 0 || GetWindowRect(layer,&mut face) == 0 { return; }
    let pinned = |w| GetWindowLongW(w,GWL_EXSTYLE) as u32 & WS_EX_TOPMOST != 0;
    let top = pinned(hwnd);
    let z_changed = pinned(layer) != top;
    if shown && !z_changed && owner.left == face.left && owner.top == face.top { return; }
    let mut flags = SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOSIZE | SWP_SHOWWINDOW;
    if !z_changed && shown { flags |= SWP_NOZORDER; }
    let after = if top { HWND_TOPMOST } else if z_changed { HWND_NOTOPMOST } else { HWND_TOP };
    SetWindowPos(layer,after,owner.left,owner.top,0,0,flags);
}

pub(super) unsafe fn tooltip(hwnd: HWND) {
    let tip = TOOL.get();
    if tip.is_null() { return; }
    let mut area = RECT::default();
    GetClientRect(hwnd, &mut area);
    if area.bottom < 10 { return; }
    let (feed, mut text) = VIEW.with(|v| {
        let data = &v.borrow().payload;
        (data["cells"].as_array().is_some_and(|c| c.len() > 5),
         wide(data["estimateTip"].as_str().unwrap_or("满周 Token 估算")))
    });
    let (edges, _, _) = units(area.right, area.bottom, feed);
    let mut info = TTTOOLINFOW {
        cbSize: size_of::<TTTOOLINFOW>() as u32,
        hwnd, uId: 1, rect: rect(edges[2], 0, edges[3], area.bottom),
        lpszText: text.as_mut_ptr(), ..Default::default()
    };
    let ptr = (&mut info as *mut TTTOOLINFOW) as isize;
    SendMessageW(tip, TTM_NEWTOOLRECTW, 0, ptr);
    SendMessageW(tip, TTM_UPDATETIPTEXTW, 0, ptr);
}

#[derive(Clone, Copy, Debug)]
struct Style {
    dark: bool,
    alpha: u8,
    blur: bool,
}
impl Style {
    fn read(raw: &Value, system_dark: bool, allowed: bool) -> Self {
        let mode = raw["mode"].as_str().unwrap_or("system");
        let opacity = raw["opacity"].as_u64().unwrap_or(75).min(100);
        let alpha = match mode {
            _ if !allowed => 255,
            "solid" => 255,
            "clear" => 0,
            _ => ((opacity * 255 + 50) / 100) as u8,
        };
        let dark = match mode {
            _ if alpha == 0 => raw["text"] == "light",
            "dark" => true,
            "light" => false,
            _ => system_dark,
        };
        Self { dark, alpha, blur: alpha != 0 && alpha != 255 && raw["blur"] == true }
    }
}

pub(super) fn background_alpha(raw:&Value)->u8{
    Style::read(raw,false,allows_transparency()).alpha
}
// DWM material is optional. Unavailable acrylic never prevents per-pixel alpha.
unsafe fn material(hwnd: HWND, style: Style) {
    let state = Some((style.dark, style.blur));
    if MATERIAL.replace(state) == state { return; }
    let dark = style.dark as i32;
    let effect = if style.blur { DWMSBT_TRANSIENTWINDOW } else { DWMSBT_NONE };
    DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE as u32, (&dark as *const i32).cast(), 4);
    DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE as u32, (&effect as *const i32).cast(), 4);
}

// Alpha here is coverage of this element, never opacity of the whole window.
#[inline]
fn over(dst: u32, rgb: u32, alpha: u8) -> u32 {
    if alpha == 0 { return dst; }
    if alpha == 255 { return 0xff000000 | rgb; }
    let a = alpha as u32;
    let inv = 255 - a;
    let mix = |shift: u32| ((((rgb >> shift) & 255) * a + ((dst >> shift) & 255) * inv + 127) / 255) << shift;
    ((a + ((dst >> 24) * inv + 127) / 255) << 24) | mix(16) | mix(8) | mix(0)
}

#[inline]
fn round_alpha(x: i32, y: i32, w: i32, h: i32, r: i32) -> u8 {
    let dx = r - x.min(w - x - 1);
    let dy = r - y.min(h - y - 1);
    if dx <= 0 || dy <= 0 { return 255; }
    let d = ((dx as f32 - 0.5).powi(2) + (dy as f32 - 0.5).powi(2)).sqrt();
    ((r as f32 + 0.5 - d).clamp(0., 1.) * 255.).round() as u8
}

#[inline]
fn clip(pixel: u32, coverage: u8) -> u32 {
    if coverage == 255 { return pixel; }
    let scale = |s: u32| ((((pixel >> s) & 255) * coverage as u32 + 127) / 255) << s;
    scale(24) | scale(16) | scale(8) | scale(0)
}

// GDI is used only for a grayscale coverage mask. This avoids ClearType color
// fringes and black rectangles on translucent pixels. Supersample low-DPI icons.
struct Dib {
    dc: HDC,
    bitmap: HBITMAP,
    old: HGDIOBJ,
    ptr: *mut u32,
    len: usize,
}
impl Dib {
    unsafe fn new(w: i32, h: i32) -> Option<Self> {
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB,
                ..Default::default()
            },
            ..Default::default()
        };
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() { return None; }
        let mut ptr = null_mut();
        let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut ptr, null_mut(), 0);
        if bitmap.is_null() || ptr.is_null() {
            if !bitmap.is_null() { DeleteObject(bitmap); }
            DeleteDC(dc);
            return None;
        }
        let old = SelectObject(dc, bitmap);
        let len = (w * h) as usize;
        std::ptr::write_bytes(ptr.cast::<u32>(), 0, len);
        Some(Self { dc, bitmap, old, ptr: ptr.cast(), len })
    }
    fn pixels(&mut self) -> &mut [u32] {
        unsafe { std::slice::from_raw_parts_mut(self.ptr, self.len) }
    }
}
impl Drop for Dib {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            DeleteObject(self.bitmap);
            DeleteDC(self.dc);
        }
    }
}

struct CachedMask{
    width:i32,height:i32,cells:Value,pixels:std::rc::Rc<[u8]>,
}
struct Scene {
    data: Value,
    width: i32, height: i32,
    edges: Vec<i32>,
    scale: f64, compact: bool,
    style: Style, colors: Palette,
    flash: bool, pressed: bool, animation: animation::Sample,
}
impl Scene {
    fn new(w: i32, h: i32) -> Self {
        let (data, dark, flash, pressed) = VIEW.with(|cell| {
            let v = cell.borrow();
            (v.payload.clone(), v.dark, v.flash.is_some_and(|t| t.elapsed().as_millis() % 1200 < 600),
             v.down.is_some_and(|d| !d.moved))
        });
        let feed = data["cells"].as_array().is_some_and(|x| x.len() > 5);
        let (edges, scale, compact) = units(w, h, feed);
        let animation=animation::sample();
        let mut style = Style::read(&data["appearance"], dark, allows_transparency());
        if let Some(alpha)=animation.alpha.filter(|_|allows_transparency()){style.alpha=alpha;}
        let mut colors = palette(style.dark);
        if CONTRAST.load(SeqCst) {
            unsafe {
                colors.surface = rgb(GetSysColor(COLOR_WINDOW));
                colors.ink = rgb(GetSysColor(COLOR_WINDOWTEXT));
                colors.label = colors.ink;
                colors.accent = rgb(GetSysColor(COLOR_HOTLIGHT));
                colors.warning = colors.ink;
                colors.alert = colors.surface;
            }
        }
        Self { data, width:w, height:h, edges, scale, compact, style, colors, flash, pressed, animation }
    }
    fn p(&self, px: i32) -> i32 { (self.scale * px as f64).round() as i32 }
    fn glyph(&self, n: usize) -> bool {
        n < 5 && !self.compact && self.edges[n+1] - self.edges[n] >= self.p(115)
    }
    unsafe fn mask(&self, dc: HDC, factor: i32) {
        let (w,h) = (self.width*factor,self.height*factor);
        let p = |x| self.p(x)*factor;
        SetBkMode(dc, TRANSPARENT as i32);
        SetTextColor(dc, 0xffffff);
        let font = |height: i32, weight: u32| {
            CreateFontW(-p(height),0,0,0,weight as i32,0,0,0,DEFAULT_CHARSET as u32,
                0,0,ANTIALIASED_QUALITY as u32,0,wide("Microsoft YaHei UI").as_ptr())
        };
        let small = font(12, FW_NORMAL);
        let large = font(if self.compact { 15 } else { 16 },FW_SEMIBOLD);
        let saved = SelectObject(dc,small);
        for (n,bounds) in self.edges.windows(2).enumerate() {
            let (left,right) = (bounds[0]*factor,bounds[1]*factor);
            let glyph = self.glyph(n);
            if glyph { icon(dc,n,left+p(10),h/2-p(10),self.scale*factor as f64*0.83,0xffffff); }
            let x = left + if glyph { p(37) } else { p(9) };
            for j in 0..2 {
                let s = self.data["cells"][n][j].as_str().unwrap_or(match (n,j) {
                    (0,0) => "Codex", (0,1) => "正在读取", (1,0) => "已用 Token",
                    (2,0) => "满周估算", (3,0) => "API 等值", (4,0) => "预计重置", _ => "—",
                });
                let mut area = if j==0 {rect(x,p(4),right-p(4),h/2-1)}
                    else {rect(x,h/2-p(2),right-p(4),h-p(3))};
                SelectObject(dc, if j==0 {small} else {large});
                DrawTextW(dc,wide(s).as_ptr(),-1,&mut area,DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX|DT_END_ELLIPSIS);
            }
        }
        SelectObject(dc,saved);
        DeleteObject(small); DeleteObject(large);
        let x=self.edges.last().unwrap()*factor;
        let pen=CreatePen(PS_SOLID, (1.45*self.scale*factor as f64).round().max(1.) as i32, 0xffffff);
        let old=SelectObject(dc,pen);
        let cx=(w+x)/2;
        let d=p(5);
        let cy=h/4;
        stroke(dc,&[(cx-d,cy),(cx+d,cy)]);
        let cy=h*3/4;
        stroke(dc,&[(cx-d,cy+d),(cx+d,cy-d)]);
        stroke(dc,&[(cx,cy-d),(cx+d,cy-d),(cx+d,cy)]);
        stroke(dc,&[(cx-d,cy),(cx-d,cy+d),(cx,cy+d)]);
        SelectObject(dc,old);
        DeleteObject(pen);
    }

    unsafe fn coverage(&self) -> Option<std::rc::Rc<[u8]>> {
        let (w,h) = (self.width,self.height);
        let cached=LAST_MASK.with_borrow(|m|m.as_ref().filter(|entry|
            entry.width==w && entry.height==h && entry.cells==self.data["cells"]).map(|entry|entry.pixels.clone()));
        if cached.is_some(){return cached}
        let factor = if self.scale<1.75 {2} else {1};
        let stride = (w*factor) as usize;
        let mut dib = Dib::new(w*factor,h*factor)?;
        self.mask(dib.dc,factor);
        GdiFlush();
        let pixels=dib.pixels();
        let mut mask=vec![0u8;(w*h) as usize];
        for y in 0..h as usize {
            let offset=y*factor as usize*stride;
            for x in 0..w as usize {
                let pos=offset+x*factor as usize;
                mask[y*w as usize+x]=if factor==1 { pixels[pos] as u8 } else {
                    (((pixels[pos]&255)+(pixels[pos+1]&255)+(pixels[pos+stride]&255)
                        +(pixels[pos+stride+1]&255)+2)/4) as u8
                };
            }
        }
        let pixels=std::rc::Rc::<[u8]>::from(mask);
        LAST_MASK.with_borrow_mut(|slot|*slot=Some(CachedMask{width:w,height:h,cells:self.data["cells"].clone(),pixels:pixels.clone()}));
        Some(pixels)
    }
    unsafe fn draw(&self)->Option<Dib>{
        let (w,h)=(self.width,self.height);
        let mask=self.coverage()?;
        let mut dib=Dib::new(w,h)?;
        let stride=w as usize;
        let pixels=dib.pixels();
        let c=&self.colors;
        let alpha=self.style.alpha;
        let surface=over(0,c.surface,alpha);
        let radius=self.p(12);
        let (pad,gutter)=(self.p(4),self.p(10));
        let gap=self.p(2);
        let low=self.data["r"]["span"].as_u64().is_some_and(|n| n<5)
            || self.data["cells"][2][0].as_str().is_some_and(|s| s.contains('缺'));
        let pct=self.data["r"]["pc"].as_f64().map(|n| (1.-self.animation.pc.unwrap_or(n)/100.).clamp(0.,1.));
        let progress=(self.edges[1]-2*gutter).max(0);
        let stop=gutter+(progress as f64*pct.unwrap_or_default()).round() as i32;
        let shadow=if self.style.dark {0x070b13} else {0xffffff};
        let mut edges=self.edges.clone();
        edges.push(w);
        for (n,span) in edges.windows(2).enumerate(){
            let (l,r)=(span[0].max(0),span[1].min(w));
            let control=r==w;
            let notice=n==5 && !control && self.data["signal"]["active"].is_object();
            let warn=n==0 && self.data["warn"]==true;
            let accent=if warn {c.warning} else {c.accent};
            let value=if control {c.label} else if n==0 {accent}
                else if notice || n==2 && low {c.warning} else {c.ink};
            let icon_end=if self.glyph(n) {l+self.p(34)} else {l};
            let base=if (notice || n==0 && self.flash) && alpha>0 {
                over(surface,c.alert,alpha.min(160))
            } else {surface};
            for y in 0..h {
                let row=y as usize*stride;
                let action=if y<h/2 {1} else {2};
                let level=self.animation.hover[action-1];
                let hover=control && level>0.001;
                let rule=y>=gutter && y<h-gutter;
                for x in l..r {
                    let pos=(y*w+x) as usize;
                    let mut pixel=base;
                    if rule && !control && x==r-1 {
                        pixel=over(pixel,c.ink,if alpha==0 {29} else {35});
                    }
                    if hover {
                        let half=h/2;
                        let local_y=y-if action==1 {0} else {half};
                        if x>=l+pad && x<r-pad && local_y>=gap && local_y<half-gap {
                            let k=round_alpha(x-l-pad,local_y-gap,r-l-pad*2,half-2*gap,self.p(6));
                            let a=if self.pressed {56} else {(29.*level).round() as u32};
                            pixel=over(pixel,c.ink,((k as u32*a)/255) as u8);
                        }
                    }
                    if n==0 && pct.is_some() && x>=gutter && x<r-gutter && y>=h-self.p(3) && y<h-self.p(1) {
                        pixel=if x<stop {over(pixel,accent,255)} else {over(pixel,accent,44)};
                    }
                    let coverage=mask[pos];
                    if alpha<170 && coverage<255 && x>0 && y>0 && x+1<w && y+1<h {
                        let rim=mask[pos-1].max(mask[pos+1]).max(mask[pos-w as usize]).max(mask[pos+w as usize]);
                        pixel=over(pixel,shadow,((rim as u32*(170-alpha) as u32)/255) as u8);
                    }
                    if coverage>0 {
                        let color=if control && hover {c.ink} else if x<icon_end {
                            if n==0 {accent} else {c.label}
                        } else if y<h/2-self.p(1) {c.label} else {value};
                        pixel=over(pixel,color,coverage);
                    }
                    pixels[row+x as usize]=clip(clip(pixel,round_alpha(x,y,w,h,radius)),self.animation.visible);
                }
            }
        }
        Some(dib)
    }
}

pub(super) unsafe fn paint(hwnd: HWND, dc: HDC, printing: bool) {
    let mut area=RECT::default();
    GetClientRect(hwnd,&mut area);
    let (w,h)=(area.right,area.bottom);
    if !(60..=8192).contains(&w) || !(10..=512).contains(&h) { return; }
    let scene=Scene::new(w,h);
    let Some(dib)=scene.draw() else { return };
    let layer=LAYER.get();
    if !printing && !layer.is_null() {
        material(hwnd,scene.style);
        let blend=BLENDFUNCTION{BlendOp:AC_SRC_OVER as u8,BlendFlags:0,SourceConstantAlpha:255,AlphaFormat:AC_SRC_ALPHA as u8};
        let size=SIZE{cx:w,cy:h};
        let mut origin=POINT::default();
        ClientToScreen(hwnd,&mut origin);
        if UpdateLayeredWindow(layer,null_mut(),&origin,&size,dib.dc,&POINT::default(),0,&blend,ULW_ALPHA)==0 {
            fallback(hwnd);
            return;
        }
        PRESENTED.set(true);
        sync_position(hwnd);
        if let Some(app) = APP.get().filter(|a| a.state::<State>().interactive_test) {
            let mut bounds=RECT::default();
            GetWindowRect(layer,&mut bounds);
            let pos=POINT{x:bounds.left+w/2,y:bounds.top+5};
            let hit=WindowFromPoint(pos)==hwnd;
            log_test(app,&format!("BGRA {}x{} @ {},{} alpha={} surface={} host={} hit={} hwnd={}",
                w,h,bounds.left,bounds.top,scene.style.alpha,IsWindowVisible(layer),IsWindowVisible(hwnd),hit, layer as usize));
        }
    } else if !dc.is_null() {
        BitBlt(dc,0,0,w,h,dib.dc,0,0,SRCCOPY);
    } else {
        InvalidateRect(hwnd, null(), 0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opaque_foreground_independent_of_background() {
        for (opacity,alpha) in [(0,0),(25,64),(50,128),(75,191),(100,255)] {
            let style=Style::read(&json!({"opacity":opacity,"mode":"light","blur":true}),true,true);
            assert_eq!(style.alpha,alpha);
            assert_eq!(style.blur,opacity>0 && opacity<100);
            let surface=over(0,0xffffff,alpha);
            assert_eq!(surface>>24,alpha as u32);
            assert_eq!(over(surface,0x234567,255),0xff234567);
            assert_eq!(clip(surface,round_alpha(0,0,904,54,12)),0);
        }
    }
    #[test]
    fn themes_and_fallbacks() {
        let defaults=Style::read(&Value::Null,true,true);
        assert!(defaults.dark && defaults.alpha==191);
        let clear=json!({"mode":"clear","text":"light","blur":true,"opacity":75});
        let t=Style::read(&clear,false,true);
        assert!(t.dark && !t.blur && t.alpha==0);
        assert_eq!(Style::read(&clear,false,false).alpha,255);
        assert_eq!(Style::read(&json!({"mode":"solid","opacity":0}),true,true).alpha,255);
        assert!(Style::read(&json!({"mode":"dark"}),false,true).dark);
    }
}
