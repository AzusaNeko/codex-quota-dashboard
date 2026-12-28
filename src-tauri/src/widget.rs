//! The always-on Windows strip uses a native Tauri window and GDI, without a WebView.
use super::*;
use std::{
    cell::RefCell,
    ptr::{null, null_mut},
    sync::OnceLock,
    time::Instant,
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::Gdi::*,
    UI::{
        Input::KeyboardAndMouse::{ReleaseCapture, SetCapture},
        Shell::{DefSubclassProc, SetWindowSubclass},
        WindowsAndMessaging::*,
    },
};
static APP: OnceLock<AppHandle> = OnceLock::new();
#[derive(Default)]
struct Display {
    payload: Value,
    flash: Option<Instant>,
    down: Option<(POINT, RECT, bool)>,
    click: Option<(Instant, i32, i32)>,
}
thread_local! { static VIEW:RefCell<Display>=RefCell::new(Display::default()); }
fn rgb(n: u32) -> u32 {
    (n >> 16) | (n & 0xff00) | ((n & 255) << 16)
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
fn rect(l: i32, t: i32, r: i32, b: i32) -> RECT {
    RECT {
        left: l,
        top: t,
        right: r,
        bottom: b,
    }
}
pub fn install(app: &AppHandle, bar: &tauri::Window) -> std::io::Result<()> {
    let _ = APP.set(app.clone());
    let h = bar.hwnd().map_err(std::io::Error::other)?.0;
    // Window subclass and GDI operations are confined to the window's owner thread.
    unsafe {
        if SetWindowSubclass(h, Some(proc), 1, 0) == 0 {
            return Err(std::io::Error::last_os_error());
        }
    }
    Ok(())
}
pub fn update(a: &AppHandle, v: Value, warning: bool) {
    if let Some(h) = a.get_window("bar").and_then(|w| w.hwnd().ok()) {
        VIEW.with(|cell| {
            let mut d = cell.borrow_mut();
            d.payload = v;
            if warning {
                d.flash = Some(Instant::now());
            }
        });
        unsafe {
            if warning {
                SetTimer(h.0, 50, 600, None);
            }
            InvalidateRect(h.0, null(), 0);
        }
    }
}
fn units(w: i32, h: i32, feed: bool) -> (Vec<i32>, f64, bool) {
    let scale = h as f64 / 54.;
    let compact = w as f64 / scale < if feed { 850. } else { 690. };
    let stop = w - (scale * 39.).round() as i32;
    let weights = if feed {
        &[102, 100, 111, 89, 118, 108][..]
    } else {
        &[102, 100, 112, 89, 125][..]
    };
    let mut edges = vec![0];
    let mut sum = 0;
    for v in weights {
        sum += v;
        edges.push(stop * sum / weights.iter().sum::<i32>());
    }
    (edges, scale, compact)
}
unsafe fn fill(dc: HDC, r: RECT, color: u32) {
    let brush = CreateSolidBrush(rgb(color));
    FillRect(dc, &r, brush);
    DeleteObject(brush);
}
unsafe fn stroke(dc: HDC, points: &[(i32, i32)]) {
    if points.is_empty() {
        return;
    }
    MoveToEx(dc, points[0].0, points[0].1, null_mut());
    for &(x, y) in &points[1..] {
        LineTo(dc, x, y);
    }
}
unsafe fn icon(dc: HDC, n: usize, x: i32, y: i32, s: f64) {
    let p = |i: i32| (s * i as f64).round() as i32;
    let draw = |pts: &[(i32, i32)]| {
        stroke(
            dc,
            &pts.iter()
                .map(|(a, b)| (x + p(*a), y + p(*b)))
                .collect::<Vec<_>>(),
        )
    };
    let pen = CreatePen(
        PS_SOLID,
        p(2).max(1),
        rgb(if n == 0 { 0x62f1d2 } else { 0xc6d6eb }),
    );
    let old = SelectObject(dc, pen);
    let brush = SelectObject(dc, GetStockObject(HOLLOW_BRUSH));
    match n {
        0 => {
            draw(&[
                (4, 19),
                (2, 15),
                (2, 10),
                (4, 6),
                (8, 3),
                (12, 2),
                (16, 3),
                (20, 6),
                (22, 10),
                (22, 15),
                (20, 19),
            ]);
            draw(&[(12, 14), (17, 7)]);
            draw(&[(5, 12), (7, 12)]);
            draw(&[(12, 5), (12, 7)]);
            Ellipse(dc, x + p(10), y + p(12), x + p(14), y + p(16));
        }
        1 => {
            draw(&[(3, 7), (12, 2), (21, 7), (12, 12), (3, 7)]);
            for j in [12, 17] {
                draw(&[(3, j), (12, j + 5), (21, j)]);
            }
        }
        2 => {
            draw(&[(2, 19), (9, 11), (13, 15), (22, 5)]);
            draw(&[(15, 5), (22, 5), (22, 12)]);
        }
        3 => {
            Ellipse(dc, x + p(2), y + p(2), x + p(23), y + p(23));
            draw(&[(8, 7), (12, 11), (16, 7)]);
            draw(&[(12, 11), (12, 19)]);
            draw(&[(7, 12), (17, 12)]);
            draw(&[(7, 15), (17, 15)]);
        }
        _ => {
            RoundRect(dc, x + p(3), y + p(5), x + p(22), y + p(22), p(4), p(4));
            draw(&[(3, 10), (21, 10)]);
            for i in [8, 16] {
                draw(&[(i, 2), (i, 7)]);
            }
            for i in [7, 12, 17] {
                draw(&[(i, 15), (i + 1, 15)]);
            }
        }
    }
    SelectObject(dc, brush);
    SelectObject(dc, old);
    DeleteObject(pen);
}
unsafe fn paint(hwnd: HWND, dc: HDC) {
    let mut r = RECT::default();
    GetClientRect(hwnd, &mut r);
    let (w, h) = (r.right, r.bottom);
    if w < 10 || h < 10 {
        return;
    }
    let (v, flash) = VIEW.with(|cell| {
        let d = cell.borrow();
        (
            d.payload.clone(),
            d.flash
                .is_some_and(|t| t.elapsed().as_millis() % 1200 < 600),
        )
    });
    let feed = v["cells"].as_array().is_some_and(|x| x.len() > 5);
    let (edges, s, compact) = units(w, h, feed);
    let p = |x: i32| (s * x as f64).round() as i32;
    let mem = CreateCompatibleDC(dc);
    let bmp = CreateCompatibleBitmap(dc, w, h);
    let old = SelectObject(mem, bmp);
    fill(mem, r, 0x26374b);
    SetBkMode(mem, TRANSPARENT as i32);
    let font = |size: i32, weight: u32| {
        CreateFontW(
            -p(size),
            0,
            0,
            0,
            weight as i32,
            0,
            0,
            0,
            DEFAULT_CHARSET as u32,
            0,
            0,
            CLEARTYPE_QUALITY as u32,
            0,
            wide("Microsoft YaHei UI").as_ptr(),
        )
    };
    let small = font(12, FW_NORMAL);
    let large = font(if compact { 14 } else { 15 }, FW_SEMIBOLD);
    let before = SelectObject(mem, small);
    for (n, bounds) in edges.windows(2).enumerate() {
        let (l, right) = (bounds[0], bounds[1]);
        let glyph = n != 5 && !compact && right - l >= p(115);
        if n == 0 && flash {
            fill(mem, rect(l, 0, right, h), 0x914911);
        }
        if n == 5 && v["signal"]["active"].is_object() {
            fill(mem, rect(l, 0, right, h), 0x775123);
        }
        if glyph {
            icon(mem, n, l + p(10), h / 2 - p(12), s);
        }
        let left = l + if glyph { p(42) } else { p(9) };
        for j in 0..2 {
            let val =
                v["cells"][n][j]
                    .as_str()
                    .unwrap_or(if j == 0 { "Codex" } else { "正在读取" });
            let color = if n == 5
                || (j == 1
                    && (n == 0 && v["warn"] == true
                        || n == 2 && v["r"]["span"].as_u64().unwrap_or(0) < 5))
            {
                0xffd68d
            } else if j == 0 {
                0xd4e0ee
            } else {
                0xffffff
            };
            let mut area = if j == 0 {
                rect(left, p(4), right - p(3), h / 2 - 1)
            } else {
                rect(left, h / 2 - p(2), right - p(3), h - p(3))
            };
            SetTextColor(mem, rgb(color));
            SelectObject(mem, if j == 0 { small } else { large });
            DrawTextW(
                mem,
                wide(val).as_ptr(),
                -1,
                &mut area,
                DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX | DT_END_ELLIPSIS,
            );
        }
        fill(mem, rect(right - 1, 0, right, h), 0x55657a);
    }
    let x = *edges.last().unwrap();
    fill(mem, rect(x, 0, w, h), 0x203148);
    let pen = CreatePen(PS_SOLID, p(2).max(1), rgb(0xeff6ff));
    let oldpen = SelectObject(mem, pen);
    for j in 0..2 {
        let y = j * h / 2;
        let cx = (w + x) / 2;
        let cy = y + h / 4;
        let d = p(6);
        fill(
            mem,
            rect(x + p(4), y + p(2), w - p(4), y + h / 2 - p(2)),
            0x3a5067,
        );
        if j == 0 {
            stroke(mem, &[(cx - d, cy), (cx + d, cy)])
        } else {
            stroke(mem, &[(cx - d, cy + d), (cx + d, cy - d)]);
            stroke(mem, &[(cx, cy - d), (cx + d, cy - d), (cx + d, cy)]);
            stroke(mem, &[(cx - d, cy), (cx - d, cy + d), (cx, cy + d)])
        }
    }
    SelectObject(mem, oldpen);
    DeleteObject(pen);
    SelectObject(mem, before);
    DeleteObject(small);
    DeleteObject(large);
    BitBlt(dc, 0, 0, w, h, mem, 0, 0, SRCCOPY);
    SelectObject(mem, old);
    DeleteObject(bmp);
    DeleteDC(mem);
}
unsafe extern "system" fn proc(
    h: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    _: usize,
    _: usize,
) -> LRESULT {
    let Some(app) = APP.get() else {
        return DefSubclassProc(h, msg, wp, lp);
    };
    match msg {
        WM_PAINT => {
            let mut ps = PAINTSTRUCT::default();
            let dc = BeginPaint(h, &mut ps);
            paint(h, dc);
            EndPaint(h, &ps);
            return 0;
        }
        WM_PRINTCLIENT => {
            paint(h, wp as HDC);
            return 0;
        }
        WM_ERASEBKGND => return 1,
        WM_TIMER if wp == 50 => {
            let done = VIEW.with(|c| {
                let mut d = c.borrow_mut();
                if d.flash.is_some_and(|t| t.elapsed().as_secs() >= 9) {
                    d.flash = None;
                }
                d.flash.is_none()
            });
            if done {
                KillTimer(h, 50);
            }
            InvalidateRect(h, null(), 0);
            return 0;
        }
        WM_SIZE => {
            let w = (lp & 65535) as i32;
            let hh = ((lp >> 16) & 65535) as i32;
            if w > 0 && hh > 0 {
                let region = CreateRoundRectRgn(0, 0, w + 1, hh + 1, hh / 3, hh / 3);
                if SetWindowRgn(h, region, 1) == 0 {
                    DeleteObject(region);
                }
            }
        }
        WM_LBUTTONDOWN | WM_LBUTTONDBLCLK => {
            let mut at = POINT::default();
            let mut bounds = RECT::default();
            GetCursorPos(&mut at);
            GetWindowRect(h, &mut bounds);
            VIEW.with(|c| c.borrow_mut().down = Some((at, bounds, false)));
            SetCapture(h);
            return 0;
        }
        WM_MOUSEMOVE => {
            let mut pos = POINT::default();
            GetCursorPos(&mut pos);
            let to = VIEW.with(|c| {
                let mut d = c.borrow_mut();
                let (at, bounds, moved) = d.down.as_mut()?;
                let (dx, dy) = (pos.x - at.x, pos.y - at.y);
                *moved |= dx.abs() + dy.abs() >= 5;
                moved.then_some((bounds.left + dx, bounds.top + dy))
            });
            if let Some((x, y)) = to {
                SetWindowPos(
                    h,
                    null_mut(),
                    x,
                    y,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
        }
        WM_CAPTURECHANGED => {
            VIEW.with(|c| c.borrow_mut().down = None);
        }
        WM_RBUTTONUP => {
            action(app, "menu");
            return 0;
        }
        WM_LBUTTONUP => {
            let down = VIEW.with(|c| c.borrow_mut().down.take());
            ReleaseCapture();
            if !matches!(down, Some((_, _, false))) {
                return 0;
            }
            let (x, y) = (
                (lp & 65535) as i16 as i32,
                ((lp >> 16) & 65535) as i16 as i32,
            );
            let mut r = RECT::default();
            GetClientRect(h, &mut r);
            let cmd = VIEW.with(|c| {
                let mut d = c.borrow_mut();
                let feed = d.payload["cells"].as_array().is_some_and(|v| v.len() > 5);
                let (edges, _, _) = units(r.right, r.bottom, feed);
                if x >= *edges.last().unwrap() {
                    return if y < r.bottom / 2 { "minimize" } else { "show" };
                }
                if x >= edges[5] {
                    return "signals";
                }
                if x >= edges[4] {
                    return "calendar";
                }
                if d.click.take().is_some_and(|(time, a, b)| {
                    time.elapsed().as_millis() < 500 && (x - a).abs() + (y - b).abs() < 8
                }) {
                    return "show";
                }
                d.click = Some((Instant::now(), x, y));
                ""
            });
            if !cmd.is_empty() {
                action(app, cmd);
            }
            return 0;
        }
        _ => {}
    }
    DefSubclassProc(h, msg, wp, lp)
}
