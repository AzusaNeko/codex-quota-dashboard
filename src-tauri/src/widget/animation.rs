//! All strip animation runs on its HWND owner thread. The timer exists only
//! while a value is in flight; dragging never enters the animation pipeline.
use super::*;
use placement::Frame;
use std::cell::Cell;

pub(super) const TIMER: usize = 52;

#[derive(Clone, Copy, PartialEq, Default)]
enum Mode {
    #[default]
    Standard,
    Reduced,
    Off,
}
impl Mode {
    fn read(value: &Value, system: bool) -> Self {
        match value.as_str() {
            Some("off") => Self::Off,
            Some("reduced") => Self::Reduced,
            _ if !system => Self::Reduced,
            _ => Self::Standard,
        }
    }
    fn duration(self, millis: u64, spatial: bool) -> u64 {
        match self {
            Self::Standard => millis,
            Self::Reduced if !spatial => millis.min(90),
            _ => 0,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Tween {
    from: f64,
    to: f64,
    start: Option<Instant>,
    ms: u64,
}
impl Tween {
    fn at(self, now: Instant) -> f64 {
        let Some(start) = self.start else {
            return self.to;
        };
        let t =
            (now.saturating_duration_since(start).as_secs_f64() * 1000. / self.ms as f64).min(1.);
        self.to + (self.from - self.to) * (1. - t).powi(3)
    }
    fn retarget(&mut self, to: f64, ms: u64, now: Instant) {
        if ms > 0 && (to - self.to).abs() < f64::EPSILON {
            return;
        }
        let from = self.at(now);
        self.from = from;
        self.to = to;
        self.ms = ms;
        self.start = (ms > 0 && (to - from).abs() > 0.0001).then_some(now);
    }
    fn step(&mut self, now: Instant) -> bool {
        if self
            .start
            .is_some_and(|s| now.saturating_duration_since(s) >= Duration::from_millis(self.ms))
        {
            self.start = None;
        }
        self.start.is_some()
    }
    fn finish(&mut self) {
        self.start = None;
    }
}
#[derive(Clone, Copy)]
struct Resize {
    start: Frame,
    end: Frame,
    progress: Tween,
}
impl Resize {
    fn sample(self, now: Instant) -> Frame {
        let t = self.progress.at(now);
        let mix = |from: i32, to: i32| (from as f64 + (to as f64 - from as f64) * t).round() as i32;
        Frame {
            x: mix(self.start.x, self.end.x),
            y: mix(self.start.y, self.end.y),
            width: mix(self.start.width, self.end.width),
            height: mix(self.start.height, self.end.height),
        }
    }
}
#[derive(Default)]
struct Tracks {
    mode: Mode,
    opacity: Tween,
    quota: Tween,
    visibility: Tween,
    hover: [Tween; 2],
    resize: Option<Resize>,
    has_data: bool,
    hiding: bool,
    armed: bool,
}
impl Tracks {
    fn finish(&mut self) {
        self.opacity.finish();
        self.quota.finish();
        self.visibility.finish();
        for hover in &mut self.hover {
            hover.finish()
        }
    }
    fn advance(&mut self, now: Instant) -> bool {
        let mut more = self.opacity.step(now) | self.quota.step(now) | self.visibility.step(now);
        for hover in &mut self.hover {
            more |= hover.step(now)
        }
        more
    }
}
thread_local! {
    static TRACKS: RefCell<Tracks> = RefCell::new(Tracks::default());
    static SYSTEM: Cell<bool> = const { Cell::new(true) };
}
pub(super) unsafe fn system() {
    let mut on = 1i32;
    if SystemParametersInfoW(
        SPI_GETCLIENTAREAANIMATION,
        0,
        (&mut on as *mut i32).cast(),
        0,
    ) != 0
    {
        SYSTEM.set(on != 0);
    }
}
unsafe fn arm(h: HWND) {
    let start = TRACKS.with_borrow_mut(|t| {
        if t.armed {
            return false;
        }
        t.armed = t.resize.is_some() || t.hiding || t.advance(Instant::now());
        t.armed
    });
    if start {
        SetTimer(h, TIMER, 15, None);
    }
}
pub(super) fn policy(h: HWND, pref: &Value) {
    let mode = Mode::read(pref, SYSTEM.get());
    let end = TRACKS.with_borrow_mut(|t| {
        if mode == t.mode {
            return None;
        }
        t.mode = mode;
        t.finish();
        t.resize.take().map(|r| r.end)
    });
    if let Some(frame) = end {
        unsafe {
            apply_frame(h, frame);
        }
    }
}
pub(super) fn standard() -> bool {
    TRACKS.with_borrow(|t| t.mode == Mode::Standard)
}
pub(super) fn resizing() -> bool {
    TRACKS.with_borrow(|t| t.resize.is_some())
}
pub(super) unsafe fn settle_resize(h: HWND) {
    if let Some(frame) = TRACKS.with_borrow_mut(|t| t.resize.take().map(|r| r.end)) {
        apply_frame(h, frame);
    }
}
pub(super) fn interrupt_resize() {
    TRACKS.with_borrow_mut(|t| t.resize = None)
}
pub(super) unsafe fn resize(h: HWND, end: Frame, animate: bool) {
    let mut r = RECT::default();
    if !animate
        || !standard()
        || dragging()
        || IsWindowVisible(h) == 0
        || GetWindowRect(h, &mut r) == 0
    {
        interrupt_resize();
        apply_frame(h, end);
        return;
    }
    let start = Frame {
        x: r.left,
        y: r.top,
        width: r.right - r.left,
        height: r.bottom - r.top,
    };
    if start == end {
        interrupt_resize();
        return;
    }
    let mut progress = Tween::default();
    progress.retarget(1., 200, Instant::now());
    TRACKS.with_borrow_mut(|t| {
        t.resize = Some(Resize {
            start,
            end,
            progress,
        })
    });
    arm(h);
}
pub(super) unsafe fn data(h: HWND, old: &Value, next: &Value) {
    let visible = IsWindowVisible(h) != 0;
    let same = old["r"].is_object()
        && next["r"].is_object()
        && old["r"]["id"] == next["r"]["id"]
        && old["r"]["end"] == next["r"]["end"];
    let now = Instant::now();
    TRACKS.with_borrow_mut(|t| {
        let active = visible && t.has_data;
        let alpha = glass::background_alpha(&next["appearance"]);
        let duration = if active && next["adjusting"] != true {
            t.mode.duration(120, false)
        } else {
            0
        };
        t.opacity.retarget(alpha as f64, duration, now);
        let duration = if active && same {
            t.mode.duration(280, true)
        } else {
            0
        };
        t.quota
            .retarget(next["r"]["pc"].as_f64().unwrap_or(0.), duration, now);
        t.has_data = true;
    });
    if visible {
        arm(h)
    }
}
pub(super) unsafe fn hover(h: HWND, button: u8) {
    let now = Instant::now();
    TRACKS.with_borrow_mut(|t| {
        let duration = t.mode.duration(100, false);
        for (i, level) in t.hover.iter_mut().enumerate() {
            level.retarget(if button == i as u8 + 1 { 1. } else { 0. }, duration, now);
        }
    });
    arm(h);
}
pub(super) struct Sample {
    pub alpha: Option<u8>,
    pub pc: Option<f64>,
    pub visible: u8,
    pub hover: [f64; 2],
}
pub(super) fn sample() -> Sample {
    let now = Instant::now();
    TRACKS.with_borrow(|t| Sample {
        alpha: t.has_data.then(|| t.opacity.at(now).round() as u8),
        pc: t.has_data.then(|| t.quota.at(now)),
        visible: (255. * t.visibility.at(now)).round() as u8,
        hover: t.hover.map(|s| s.at(now)),
    })
}
pub(super) fn show(bar: &tauri::Window, on: bool) {
    let bar = bar.clone();
    let owner = bar.clone();
    let _ = owner.run_on_main_thread(move || unsafe {
        let Ok(handle) = bar.hwnd() else { return };
        let h = handle.0;
        let now = Instant::now();
        let shown = IsWindowVisible(h) != 0;
        let immediate = TRACKS.with_borrow_mut(|t| {
            let ms = if glass::allows_transparency() {
                t.mode.duration(if on { 155 } else { 120 }, false)
            } else {
                0
            };
            if !shown {
                t.visibility.retarget(0., 0, now)
            }
            t.visibility.retarget(if on { 1. } else { 0. }, ms, now);
            t.hiding = !on && t.visibility.start.is_some();
            !on && !t.hiding
        });
        if immediate {
            let _ = bar.hide();
        } else {
            if on && !shown {
                let _ = bar.show();
            }
            repaint(h);
            arm(h);
        }
    });
}
pub(super) unsafe fn step(app: &AppHandle, h: HWND) {
    let now = Instant::now();
    let shown = IsWindowVisible(h) != 0;
    let (frame, hide, more) = TRACKS.with_borrow_mut(|t| {
        if !shown {
            t.finish()
        }
        let mut more = t.advance(now);
        let frame = t.resize.map(|mut r| {
            let running = shown && r.progress.step(now);
            if !running {
                r.progress.finish()
            }
            t.resize = running.then_some(r);
            more |= running;
            r.sample(now)
        });
        let hide = t.hiding && t.visibility.start.is_none();
        if hide {
            t.hiding = false;
            t.finish();
            more = false;
        }
        let frame = if hide {
            t.resize.take().map(|r| r.end).or(frame)
        } else {
            frame
        };
        t.armed = more;
        (frame, hide, more)
    });
    if !more {
        KillTimer(h, TIMER);
    }
    if let Some(f) = frame {
        apply_frame(h, f);
    }
    if hide {
        if let Some(bar) = app.get_window("bar") {
            let _ = bar.hide();
        }
    } else if shown {
        repaint(h);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn interruption_reverses_from_the_current_position() {
        let start = Instant::now();
        let mut x = Tween::default();
        x.retarget(1., 220, start);
        let mid = start + Duration::from_millis(81);
        let partial = x.at(mid);
        assert!(partial > 0. && partial < 1.);
        x.retarget(0., 220, mid);
        assert_eq!(x.at(mid), partial);
        assert!(x.at(mid + Duration::from_millis(40)) < partial);
        assert!(!x.step(mid + Duration::from_millis(220)));
        assert_eq!(x.at(mid + Duration::from_millis(220)), 0.);
    }
    #[test]
    fn system_preference_skips_geometry_and_off_skips_everything() {
        let m = Mode::read(&json!("standard"), false);
        assert_eq!(m.duration(220, true), 0);
        assert_eq!(m.duration(160, false), 90);
        assert_eq!(Mode::read(&json!("off"), true).duration(160, false), 0);
        assert_eq!(
            Mode::read(&json!("standard"), true).duration(200, true),
            200
        );
    }
    #[test]
    fn idle_tracks_need_no_timer() {
        let mut t = Tracks::default();
        let now = Instant::now();
        t.opacity.retarget(191., 120, now);
        t.hover[0].retarget(1., 80, now);
        assert!(t.advance(now));
        assert!(!t.advance(now + Duration::from_millis(121)));
        assert!(!t.advance(now + Duration::from_secs(1)));
    }
}
