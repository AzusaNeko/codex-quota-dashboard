#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering::SeqCst},
        mpsc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, LogicalSize, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
mod placement;
mod platform;
#[cfg(target_os = "macos")]
mod macos_dashboard;
#[cfg(windows)]
mod widget;
const TITLE: &str = "Codex 额度看板";
const MIN_WIDTH: f64 = 810.;
const MIN_HEIGHT: f64 = 560.;

#[derive(Default)]
struct State {
    input: Mutex<Option<ChildStdin>>,
    pending: Mutex<HashMap<u64, mpsc::Sender<Result<Value, String>>>>,
    seq: AtomicU64,
    saving: AtomicBool,
    closed: AtomicBool,
    epoch: AtomicU64,
    loading: AtomicBool,
    hidden: AtomicBool,
    requested: Mutex<Option<String>>,
    info: Mutex<Value>,
    bar: Mutex<Value>,
    preview: Mutex<Option<Value>>,
    #[cfg(target_os = "macos")]
    blur_active: AtomicBool,
    layout: Mutex<Value>,
    dir: PathBuf,
    engine: PathBuf,
    migration: Value,
    smoke: bool,
    interactive_test: bool,
    #[cfg(target_os = "macos")]
    strip_epoch: AtomicU64,
    #[cfg(target_os = "macos")]
    size_epoch: AtomicU64,
    #[cfg(target_os = "macos")]
    prefer_less: AtomicBool,
}
fn read(path: &Path) -> Value {
    fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(json!({}))
}
fn send(app: &AppHandle, op: &str, args: Value, id: u64) -> Result<(), String> {
    let s = app.state::<State>();
    let mut guard = s.input.lock().unwrap();
    let stream = guard.as_mut().ok_or("统计服务未连接")?;
    writeln!(stream, "{}", json!({"op":op,"args":args,"id":id}))
        .map_err(|_| "统计服务连接中断".into())
}
fn request(app: &AppHandle, op: &str, args: Value) -> Result<Value, String> {
    let s = app.state::<State>();
    let id = s.seq.fetch_add(1, SeqCst) + 1;
    let (tx, rx) = mpsc::channel();
    s.pending.lock().unwrap().insert(id, tx);
    let result = send(app, op, args, id).and_then(|()| {
        rx.recv_timeout(Duration::from_secs(40))
            .map_err(|_| "等待数据超时".to_string())?
    });
    s.pending.lock().unwrap().remove(&id);
    result
}
fn post(app: &AppHandle, label: &str, event: &str, data: &Value) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.eval(format!(
            "window.__quotaDispatch?.({})",
            json!({"event":event,"data":data})
        ));
    }
}
fn log_test(app: &AppHandle, text: &str) {
    let s = app.state::<State>();
    if s.smoke {
        if let Ok(mut f) = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(s.dir.join("result.log"))
        {
            let _ = writeln!(f, "{text}");
        }
    }
}
fn service(app: &AppHandle) -> std::io::Result<()> {
    let s = app.state::<State>();
    let mut child = Command::new(
        s.engine
            .join(if cfg!(windows) { "node.exe" } else { "node" }),
    );
    child
        .current_dir(&s.engine)
        .arg("service.cjs")
        .env("QUOTA_DATA", &s.dir)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .env("NODE_USE_ENV_PROXY", "1")
        .env("NODE_USE_SYSTEM_CA", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if s.smoke {
        child
            .env("QUOTA_OFFLINE", "1")
            .env("CODEX_HOME", s.dir.join("fixtures"))
            .env("QUOTA_CACHE", s.dir.join("cache"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        child.creation_flags(0x08000000);
    }
    let mut child = child.spawn()?;
    *s.input.lock().unwrap() = child.stdin.take();
    let output = child.stdout.take().unwrap();
    let a = app.clone();
    thread::spawn(move || {
        for line in BufReader::new(output).lines().map_while(Result::ok) {
            let Ok(msg) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            let event = msg["event"].as_str().unwrap_or_default();
            if event == "reply" || event == "error" {
                if let Some(tx) = a
                    .state::<State>()
                    .pending
                    .lock()
                    .unwrap()
                    .remove(&msg["id"].as_u64().unwrap_or(0))
                {
                    let _ = tx.send(if event == "reply" {
                        Ok(msg["data"].clone())
                    } else {
                        Err("操作失败".to_string())
                    });
                }
            } else {
                let handle = a.clone();
                let _ = a.run_on_main_thread(move || receive(&handle, &msg));
            }
        }
        let _ = child.wait();
        let state = a.state::<State>();
        state.pending.lock().unwrap().clear();
        if !state.closed.load(SeqCst) {
            log_test(&a, "engine unavailable");
            *state.input.lock().unwrap() = None;
            thread::sleep(Duration::from_secs(4));
            if !state.closed.load(SeqCst) {
                let _ = service(&a);
            }
        }
    });
    let _ = send(
        app,
        "opts",
        json!(["startup", platform::startup(app, None)]),
        0,
    );
    Ok(())
}
// Both preview and saved preferences use the real strip. A preview never changes
// the saved preference, the pin setting or the dashboard lifecycle.
fn render_strip(a: &AppHandle, mut data: Value) {
    let state = a.state::<State>();
    if let Some(style) = state.preview.lock().unwrap().clone() {
        data["appearance"] = style;
        data["adjusting"] = json!(true);
    }
    #[cfg(windows)]
    widget::update(a, data, false);
    #[cfg(target_os = "macos")]
    {
        use tauri::window::{Effect, EffectState, EffectsBuilder};
        let style = &data["appearance"];
        let blur = style["blur"] == true
            && !matches!(style["mode"].as_str(), Some("clear" | "solid"))
            && (1..100).contains(&style["opacity"].as_i64().unwrap_or(75));
        if state.blur_active.swap(blur, SeqCst) != blur {
            if let Some(w) = a.get_window("bar") {
                let effect = blur.then(|| {
                    EffectsBuilder::new()
                        .effect(Effect::Popover)
                        .state(EffectState::Active)
                        .radius(12.)
                        .build()
                });
                let _ = w.set_effects(effect);
            }
        }
        post(a, "bar", "bar", &data);
    }
}
fn set_strip(a:&AppHandle,on:bool){
    let Some(bar)=a.get_window("bar") else{return};
    #[cfg(windows)]
    widget::show(&bar,on);
    #[cfg(target_os="macos")]
    {
        let state=a.state::<State>();
        let epoch=state.strip_epoch.fetch_add(1,SeqCst)+1;
        if on {let _=bar.show();}
        post(a,"bar","visible",&json!(on));
        if !on {
            let delay=match state.info.lock().unwrap()["motion"].as_str(){
                Some("off")=>0,Some("reduced")=>85,_=>125,
            };
            let app=a.clone();
            thread::spawn(move||{
                thread::sleep(Duration::from_millis(delay));
                let runner=app.clone();
                let _=app.run_on_main_thread(move||{
                    if runner.state::<State>().strip_epoch.load(SeqCst)==epoch { let _=bar.hide(); }
                });
            });
        }
    }
}
fn preview_strip(a: &AppHandle, style: Option<Value>) {
    let state = a.state::<State>();
    let open = a.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false));
    let show = style.is_some() && open;
    *state.preview.lock().unwrap() = style.filter(|_| open);
    let payload = state.bar.lock().unwrap().clone();
    render_strip(a, payload);
    if open {set_strip(a,show);}
}
fn receive(a: &AppHandle, msg: &Value) {
    let s = a.state::<State>();
    let data = &msg["data"];
    match msg["event"].as_str().unwrap_or_default() {
        "bar" => {
            *s.bar.lock().unwrap() = data.clone();
            if let Some(tray) = a.tray_by_id("quota") {
                let _ = tray.set_tooltip(data["tip"].as_str());
            }
            render_strip(a, data.clone());
        }
        "info" => {
            let prev = std::mem::replace(&mut *s.info.lock().unwrap(), data.clone());
            if prev["compact"] != data["compact"] || prev["tibo"] != data["tibo"] {
                place_strip(a,false,true);
            }
            if prev["pinned"] != data["pinned"] {
                if let Some(w) = a.get_window("bar") {
                    let _ = w.set_always_on_top(data["pinned"] != false);
                }
            }
            if ["pinned", "compact", "stage"]
                .iter()
                .any(|k| prev[*k] != data[*k])
            {
                menu(a);
            }
            post(a, "main", "info", data);
        }
        "signals" => post(a, "main", "signals", data),
        "notify" => platform::notify(a, data),
        "warning" => {
            #[cfg(windows)]
            widget::update(a, s.bar.lock().unwrap().clone(), true);
            #[cfg(target_os = "macos")]
            post(a, "bar", "warning", data);
        }
        "url" => {
            if let Some(url) = data.as_str() {
                if url == "https://github.com/AzusaNeko/codex-quota-dashboard"
                    || url == "https://tibo.watch/"
                    || url.starts_with("https://x.com/thsottiaux/status/")
                {
                    let _ = open::that_detached(url);
                }
            }
        }
        "quit" => a.exit(0),
        _ => {}
    }
}
fn save_layout(a: &AppHandle) {
    let s = a.state::<State>();
    let layout = s.layout.lock().unwrap();
    let _ = fs::write(s.dir.join("layout-v2.json"), layout.to_string());
}
fn strip_size(app: &AppHandle) -> placement::Strip {
    let s = app.state::<State>();
    let info = s.info.lock().unwrap();
    placement::Strip {
        compact: info["compact"] == true,
        feed: info["tibo"] == true,
    }
}
fn position(app: &AppHandle, reset: bool) {place_strip(app,reset,false)}
fn place_strip(app: &AppHandle, reset: bool, animate:bool) {
    let Some(w) = app.get_window("bar") else {
        return;
    };
    let state = app.state::<State>();
    let saved = {
        let loc = state.layout.lock().unwrap();
        loc["x"]
            .as_i64()
            .zip(loc["y"].as_i64())
            .and_then(|(x, y)| Some((i32::try_from(x).ok()?, i32::try_from(y).ok()?)))
    };
    let point = if reset { None } else { saved };
    let monitor =
        point.and_then(|(x, y)| app.monitor_from_point(x as f64, y as f64).ok().flatten());
    let point = point.filter(|_| monitor.is_some());
    let Some(target) = monitor.or_else(|| app.primary_monitor().ok().flatten()) else {
        return;
    };
    let Some(frame) = placement::Screen::on(&target).restore(strip_size(app), point) else {
        return;
    };
    #[cfg(windows)]
    widget::place(&w, frame,animate);
    #[cfg(target_os = "macos")]
    {
        let token=state.size_epoch.fetch_add(1,SeqCst)+1;
        let standard=state.info.lock().unwrap()["motion"]=="standard" && !state.prefer_less.load(SeqCst);
        if animate && standard && w.is_visible().unwrap_or(false) {
            if let (Ok(pos),Ok(size))=(w.outer_position(),w.inner_size()) {
                let app=app.clone();
                thread::spawn(move||{
                    let start=std::time::Instant::now();
                    loop {
                        let state=app.state::<State>();
                        if token!=state.size_epoch.load(SeqCst){break}
                        let t=(start.elapsed().as_secs_f64()/0.2).min(1.);
                        let progress=1.-(1.-t).powi(3);
                        let mix=|a:i32,b:i32| (a as f64+(b-a) as f64*progress).round() as i32;
                        let (x,y)=(mix(pos.x,frame.x),mix(pos.y,frame.y));
                        let (width,height)=(mix(size.width as i32,frame.width) as u32,mix(size.height as i32,frame.height) as u32);
                        let window=w.clone();
                        let _=app.run_on_main_thread(move||{
                            if token==window.state::<State>().size_epoch.load(SeqCst){
                                let _=window.set_position(tauri::PhysicalPosition::new(x,y));
                                let _=window.set_size(tauri::PhysicalSize::new(width,height));
                            }
                        });
                        if t>=1. {break}
                        thread::sleep(Duration::from_millis(16));
                    }
                });
                return;
            }
        }
        let _ = w.set_position(tauri::PhysicalPosition::new(frame.x, frame.y));
        let _ = w.set_size(tauri::PhysicalSize::new(
            frame.width as u32,
            frame.height as u32,
        ));
    }
}
fn remember_bar(handle: &AppHandle, x: i32, y: i32) {
    if x <= -30000 || y <= -30000 {
        return;
    }
    let state = handle.state::<State>();
    let mut loc = state.layout.lock().unwrap();
    if loc["x"] == x && loc["y"] == y {
        return;
    }
    loc["x"] = json!(x);
    loc["y"] = json!(y);
    drop(loc);
    if !state.saving.swap(true, SeqCst) {
        let app = handle.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(400));
            app.state::<State>().saving.store(false, SeqCst);
            save_layout(&app);
        });
    }
}
// Windows can report the size of a minimized caption (e.g. 144 x 17.5 at 200%).
// Keep the last normal bounds separately from the maximize flag. Allow one
// logical pixel of rounding at fractional display scales.
fn valid_bounds(width: f64, height: f64) -> bool {
    width >= MIN_WIDTH - 1. && height >= MIN_HEIGHT - 1.
}
fn record_bounds(layout: &mut Value, width: f64, height: f64, maximized: bool) {
    if !valid_bounds(width, height) {
        return;
    }
    layout["max"] = json!(maximized);
    if !maximized {
        layout["width"] = json!(width);
        layout["height"] = json!(height);
    }
}
fn remember_dashboard(a: &AppHandle, w: &tauri::WebviewWindow) {
    // A separate macOS Space is not the window's restored desktop size.
    #[cfg(target_os = "macos")]
    if w.is_fullscreen().unwrap_or(false) {
        return;
    }
    if w.is_minimized().unwrap_or(true) {
        return;
    }
    if let (Ok(size), Ok(scale), Ok(max)) = (w.inner_size(), w.scale_factor(), w.is_maximized()) {
        let size = size.to_logical::<f64>(scale);
        let state = a.state::<State>();
        let mut layout = state.layout.lock().unwrap();
        record_bounds(&mut layout, size.width, size.height, max);
    }
}
fn fold(a: &AppHandle, minimize: bool) {
    let s = a.state::<State>();
    if s.preview.lock().unwrap().take().is_some() {
        let data = s.bar.lock().unwrap().clone();
        render_strip(a, data);
    }
    *s.requested.lock().unwrap() = None;
    s.hidden.store(minimize, SeqCst);
    let epoch = s.epoch.fetch_add(1, SeqCst) + 1;
    if let Some(w) = a.get_webview_window("main") {
        remember_dashboard(a, &w);
        save_layout(a);
        post(a,"main","suspended",&json!(true));
        let _ = w.hide();
        let app = a.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(10));
            let a = app.clone();
            let _ = app.run_on_main_thread(move || {
                if a.state::<State>().epoch.load(SeqCst) == epoch {
                    if let Some(w) = a.get_webview_window("main") {
                        if !w.is_visible().unwrap_or(true) {
                            let _ = w.destroy();
                        }
                    }
                }
            });
        });
    }
    set_strip(a,!minimize);
    menu(a);
}
fn show_ready(a: &AppHandle) {
    let s = a.state::<State>();
    s.loading.store(false, SeqCst);
    let Some(action) = s.requested.lock().unwrap().take() else {
        return;
    };
    if let Some(w) = a.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        remember_dashboard(a, &w);
        let _ = w.set_focus();
        set_strip(a,false);
        post(a,"main","suspended",&json!(false));
        post(a, "main", "command", &json!(action));
    }
}
fn expand(app: &AppHandle, cmd: &str) {
    let s = app.state::<State>();
    if cmd == "show" {
        if let Some(current) = app.get_webview_window("main") {
            if current.is_visible().unwrap_or(false) && !current.is_minimized().unwrap_or(true) {
                let _ = current.set_focus();
                return;
            }
        }
    }
    s.epoch.fetch_add(1, SeqCst);
    s.hidden.store(false, SeqCst);
    *s.requested.lock().unwrap() = Some(cmd.to_owned());
    if s.loading.swap(true, SeqCst) {
        return;
    }
    if app.get_webview_window("main").is_some() {
        show_ready(app);
        return;
    }
    let a = app.clone();
    thread::spawn(move || {
        let state = a.state::<State>();
        let bounds = state.layout.lock().unwrap().clone();
        let size = a
            .primary_monitor()
            .ok()
            .flatten()
            .map(|m| m.work_area().size.to_logical::<f64>(m.scale_factor()))
            .unwrap_or(LogicalSize::new(1410., 930.));
        let init = format!(
            "window.__quotaMigration={};window.__quotaTest={};window.__quotaMotion={};",
            state.migration, state.smoke && !state.interactive_test, state.info.lock().unwrap()["motion"]
        );
        let mut builder =
            WebviewWindowBuilder::new(&a, "main", WebviewUrl::App("index.html".into()))
                .title(TITLE)
                .visible(false)
                .initialization_script(init)
                .inner_size(
                    bounds["width"].as_f64().unwrap_or(1410.).min(size.width),
                    bounds["height"].as_f64().unwrap_or(930.).min(size.height),
                )
                .min_inner_size(MIN_WIDTH.min(size.width), MIN_HEIGHT.min(size.height))
                .center()
                .maximized(bounds["max"] == true)
                .on_navigation(|u| {
                    matches!(
                        (u.scheme(), u.host_str()),
                        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
                    ) && u.port().is_none()
                })
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny);
        #[cfg(windows)]
        {
            builder = builder
                .decorations(false)
                .shadow(true)
                .initialization_script("window.__quotaTitlebar = true;")
                .data_directory(state.dir.join("WebView2"));
        }
        #[cfg(target_os = "macos")]
        {
            // Keep the titled NSWindow and its standard buttons. Only the
            // WebView's content rect extends through the transparent title.
            builder = builder
                .decorations(true)
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(18., 16.))
                .transparent(true)
                .initialization_script("window.__quotaMacOS = true;");
        }
        let result = builder.build();
        if let Ok(w) = result {
            let handle = a.clone();
            w.on_window_event(move |event| match event {
                WindowEvent::CloseRequested { api, .. } => {
                    if !handle.state::<State>().closed.load(SeqCst) {
                        api.prevent_close();
                        fold(&handle, false);
                    }
                }
                #[cfg(target_os = "macos")]
                WindowEvent::ScaleFactorChanged { .. } => {
                    // Moving between Retina and non-Retina displays need
                    // not change the logical size of the WebView.
                    if let Some(w) = handle.get_webview_window("main") {
                        let _ = macos_dashboard::update(w, false);
                    }
                }
                WindowEvent::Resized(_) => {
                    let Some(w) = handle.get_webview_window("main") else {
                        return;
                    };
                    if !w.is_visible().unwrap_or(false) {
                        return;
                    }
                    if w.is_minimized().unwrap_or(false) {
                        // The yellow traffic light keeps the native miniwindow.
                        #[cfg(not(target_os = "macos"))]
                        fold(&handle, false);
                    } else {
                        // Cache resize events in memory. Only persist when folding or exiting.
                        remember_dashboard(&handle, &w);
                    }
                }
                _ => {}
            });
        } else {
            state.loading.store(false, SeqCst);
            log_test(&a, "window failed");
            rfd::MessageDialog::new()
                .set_title(TITLE)
                .set_description("无法打开系统 WebView，请检查系统组件后重试。")
                .show();
        }
    });
}

fn menu(a: &AppHandle) {
    let Some(t) = a.tray_by_id("quota") else {
        return;
    };
    let s = a.state::<State>();
    let info = s.info.lock().unwrap().clone();
    let mark = |x: bool| if x { "✓ " } else { "    " };
    let exit = if cfg!(windows) && info["auto"] != false && info["stage"] == "ready" {
        "更新并退出"
    } else {
        "退出看板"
    };
    let mut m = MenuBuilder::new(a)
        .text("show", "打开完整看板")
        .text("calendar", "重置日历")
        .text("signals", "Tibo 重置消息")
        .text(
            "fold",
            if s.hidden.load(SeqCst) {
                "恢复悬浮条"
            } else {
                "收起到悬浮条"
            },
        )
        .text(
            "minimize",
            if cfg!(windows) {
                "最小化到托盘"
            } else {
                "最小化到菜单栏"
            },
        )
        .separator()
        .text(
            "pinned",
            format!("{}悬浮条置顶", mark(info["pinned"] != false)),
        )
        .text(
            "compact",
            format!("{}紧凑模式", mark(info["compact"] == true)),
        )
        .text("resetPosition", "恢复默认位置")
        .text("refresh", "立即刷新")
        .separator()
        .text(
            "updates",
            format!("设置与更新 · v{}", env!("CARGO_PKG_VERSION")),
        );
    if info["stage"] == "ready" {
        m = m.text(
            "install",
            format!("安装更新 {}", info["next"].as_str().unwrap_or("")),
        );
    }
    if let Ok(menu) = m.text("exit", exit).build() {
        let _ = t.set_menu(Some(menu));
    }
}
fn action(a: &AppHandle, id: &str) {
    let s = a.state::<State>();
    match id {
        "show" | "calendar" | "signals" | "updates" => expand(a, id),
        "minimize" => fold(a, true),
        "fold" => fold(a, false),
        "menu" => {
            if let Some(t) = a.tray_by_id("quota") {
                let _ = t.show_menu();
            }
        }
        "refresh" | "exit" => {
            let _ = send(a, id, json!([]), 0);
        }
        "resetPosition" => {
            position(a, true);
            fold(a, false);
        }
        "install" => {
            let _ = send(a, "opts", json!(["install"]), 0);
        }
        "compact" | "pinned" => {
            let v = s.info.lock().unwrap()[id] == true;
            let _ = send(a, "opts", json!([id, !v]), 0);
        }
        "drag" => {
            if let Some(w) = a.get_window("bar") {
                let _ = w.start_dragging();
            }
        }
        _ => {}
    }
}
fn write_csv(a: &AppHandle, csv: &str) -> bool {
    let name = if csv.starts_with("\u{feff}\"项目名称\",\"模型\",\"日期\",\"当日Token\"") {
        "项目热力图"
    } else if csv.starts_with("\u{feff}\"项目名称\",\"所选模型\"") {
        "项目分布"
    } else if csv.starts_with("\u{feff}\"项目名称\",\"模型\"") {
        "模型对比"
    } else if csv.starts_with("\u{feff}\"项目名称\"") {
        "项目用量"
    } else if csv.starts_with("\u{feff}\"时段\",\"项目名称\",\"模型\"") {
        "用量明细"
    } else if csv.starts_with("\u{feff}\"对比组别\"") {
        "同模型对比"
    } else if csv.starts_with("\u{feff}\"推算重置时间\"") {
        "额度记录"
    } else if csv.starts_with("\u{feff}\"模型名称\",\"本机Token\"") {
        "模型明细"
    } else if csv.starts_with("\u{feff}\"用量构成\",\"套餐\"") {
        "用量构成"
    } else {
        return false;
    };
    if csv.len() > 24_000_000 {
        return false;
    }
    let s = a.state::<State>();
    let path = if s.smoke {
        s.dir.join("test.csv")
    } else {
        let Some(file) = rfd::FileDialog::new()
            .set_title(format!("导出{name}"))
            .add_filter("CSV 表格", &["csv"])
            .set_file_name(format!("Codex-{name}.csv"))
            .save_file()
        else {
            return false;
        };
        file
    };
    if !path
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("csv"))
        || fs::write(path, csv.as_bytes()).is_err()
    {
        if !s.smoke {
            rfd::MessageDialog::new()
                .set_title(TITLE)
                .set_description("无法保存 CSV，请检查文件扩展名和写入权限。")
                .show();
        }
        return false;
    }
    true
}
#[tauri::command]
async fn ui(window: tauri::WebviewWindow, op: String, args: Vec<Value>) -> Result<Value, String> {
    let a = window.app_handle().clone();
    let name = args
        .first()
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    if window.label() == "bar" {
        if op != "bar" {
            return Err("bar only".into());
        }
        #[cfg(target_os="macos")]
        if matches!(name.as_str(),"down"|"drag"|"reduce"|"allowMotion") {
            let state=a.state::<State>();
            state.size_epoch.fetch_add(1,SeqCst);
            if name=="reduce"||name=="allowMotion" {state.prefer_less.store(name=="reduce",SeqCst);}
        }
        if name == "ready" {
            let data = a.state::<State>().bar.lock().unwrap().clone();
            if !data.is_null() {
                post(&a, "bar", "bar", &data);
            }
        } else if matches!(
            name.as_str(),
            "calendar" | "signals" | "show" | "minimize" | "drag" | "menu"
        ) {
            action(&a, &name)
        }
        return Ok(Value::Null);
    }
    if window.label() != "main" {
        return Err("window".into());
    }
    #[cfg(target_os = "macos")]
    match op.as_str() {
        "ready" => return macos_dashboard::update(window, true),
        "macMetrics" => return macos_dashboard::update(window, false),
        "macDoubleClick" => return macos_dashboard::double_click(window),
        "macDrag" => return window.start_dragging().map(|_| Value::Null).map_err(|e| e.to_string()),
        _ => {}
    }
    match op.as_str(){
  "ready"=>{show_ready(&a);log_test(&a,"dashboard ready");}
  "preview"=>{
    let style=args.first().filter(|v| v.is_object()).cloned();
    let app=a.clone();
    a.run_on_main_thread(move||preview_strip(&app,style)).map_err(|e|e.to_string())?;
    #[cfg(windows)]
    if !widget::allows_transparency(){
      return Ok(json!("系统已关闭透明效果或启用了高对比度，当前使用纯色背景。"));
    }
  }
  "fold"=>{let _=send(&a,"opts",json!(["pinned",true]),0);fold(&a,false);}
  "site"=>{if matches!(name.as_str(),"https://developers.openai.com/api/docs/pricing"|"https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits"){let _=open::that_detached(name);}}
  "select"|"tab"=>{send(&a,&op,json!(args),0)?;}
  "save"=>return tauri::async_runtime::spawn_blocking(move||json!(write_csv(&a,&name))).await.map_err(|e|e.to_string()),
  "read"|"opts"|"signals"=>{
    let mut values=json!(args);
    if op=="opts"{
       if name=="resetPosition"{position(&a,true)}
       if name=="showBar"{fold(&a,false)}
       if name=="startup"{let value=platform::startup(&a,values[1].as_bool());values=json!(["startup",value]);}
    }
    return tauri::async_runtime::spawn_blocking(move||request(&a,&op,values)).await.map_err(|e|e.to_string())?;
  }
  "test" if a.state::<State>().smoke=>{
    #[cfg(windows)]
    if window.is_decorated().unwrap_or(true) || !window.is_resizable().unwrap_or(false) {
      log_test(&a, "FAIL dashboard titlebar or resizing");
      a.exit(2);
      return Ok(Value::Null);
    }
    #[cfg(windows)]
    if !widget::is_borderless(&a) {
      log_test(&a, "FAIL native frame on floating strip");
      a.exit(2);
      return Ok(Value::Null);
    }
    log_test(&a,&name);
    #[cfg(windows)]
    if name=="MINIMIZE" {
      return tauri::async_runtime::spawn_blocking(move || {
        for _ in 0..60 {
          if !window.is_visible().unwrap_or(true) && a.get_window("bar").is_some_and(|b| b.is_visible().unwrap_or(false)) {
            let saved=read(&a.state::<State>().dir.join("layout-v2.json"));
            let width=saved["width"].as_f64().unwrap_or_default();
            let height=saved["height"].as_f64().unwrap_or_default();
            if !valid_bounds(width,height) {
              return Err(format!("minimized caption saved as dashboard: {width} x {height}"));
            }
            log_test(&a,&format!("minimize returned to floating strip, retained {width} x {height}"));
            expand(&a,"show");
            return Ok(Value::Null);
          }
          thread::sleep(Duration::from_millis(50));
        }
        Err("minimize did not show the strip".to_string())
      }).await.map_err(|e| e.to_string())?;
    }
    if name=="REOPEN"{
    // On Windows the test clicks the actual caption close button.
    #[cfg(not(windows))]
    fold(&a,false);
    thread::spawn(move||{
      thread::sleep(Duration::from_secs(12));
      if a.get_webview_window("main").is_some(){log_test(&a,"FAIL window retained");a.exit(2);return}
      if !a.get_window("bar").is_some_and(|b| b.is_visible().unwrap_or(false)){log_test(&a,"FAIL no strip after close");a.exit(2);return}
      log_test(&a,"dashboard released");expand(&a,"show");
    });
   }else if name=="PASS"{a.exit(0)}else if name.starts_with("FAIL"){a.exit(2)}}
  _=>return Err("invalid command".into())
 }
    Ok(Value::Null)
}
fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let a = app.handle().clone();
    let smoke = std::env::args().any(|x| x == "--self-test");
    // Manual acceptance uses the same isolated, offline fixture and never
    // forwards a launch to the user's normal single-instance application.
    let interactive_test = smoke && std::env::args().any(|x| x == "--interactive");
    let exe = std::env::current_exe()?;
    let folder = exe.parent().unwrap();
    let dir = if smoke {
        std::env::var_os("QUOTA_TEST_DIR")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute() && p.ends_with("quota-test"))
            .ok_or("Missing test directory")?
    } else {
        app.path().config_dir()?.join("CodexQuotaDesktop")
    };
    fs::create_dir_all(&dir)?;
    let engine = if cfg!(windows) {
        folder.join("resources/app")
    } else {
        folder.join("../Resources/app")
    };
    let prefs = read(&dir.join("window.json"));
    let mut layout = read(&dir.join("layout-v2.json"));
    if !layout.is_object() {
        layout = json!({})
    }
    // Recover old installations that persisted the minimized rectangle.
    if !valid_bounds(
        layout["width"].as_f64().unwrap_or_default(),
        layout["height"].as_f64().unwrap_or_default(),
    ) {
        layout["width"] = Value::Null;
        layout["height"] = Value::Null;
    }
    for field in ["width", "height", "max", "x", "y"] {
        if layout[field].is_null() {
            layout[field] = prefs[field].clone()
        }
    }
    let migration = platform::legacy(&dir);
    let start_info =
        json!({"pinned":true,"compact":prefs["compact"]==true,"tibo":prefs["tibo"]==true,"motion":prefs["motion"]});
    app.manage(State {
        dir,
        engine,
        smoke,
        interactive_test,
        migration,
        layout: Mutex::new(layout),
        info: Mutex::new(start_info),
        ..Default::default()
    });
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    let icon = if cfg!(target_os = "macos") {
        tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?
    } else {
        app.default_window_icon().unwrap().clone()
    };
    let tray = TrayIconBuilder::with_id("quota");
    let tray = if cfg!(target_os = "macos") {
        tray.icon_templated(icon)
    } else {
        tray.icon(icon)
    };
    tray.tooltip(TITLE)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| action(app, e.id().as_ref()))
        .on_tray_icon_event(|t, e| {
            if matches!(
                e,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                expand(t.app_handle(), "show")
            }
        })
        .build(app)?;
    menu(&a);
    #[cfg(windows)]
    let bar = tauri::window::WindowBuilder::new(app, "bar")
        .title("Codex 额度悬浮条")
        .inner_size(761., 54.)
        .visible(false)
        .focused(false)
        .focusable(false)
        .always_on_top(true)
        .decorations(false)
        .no_redirection_bitmap(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .build()?;
    #[cfg(target_os = "macos")]
    let bar = {
        let b = WebviewWindowBuilder::new(app, "bar", WebviewUrl::App("float.html".into()))
            .title("Codex 额度悬浮条")
            .inner_size(761., 54.)
            .visible(false)
            .focused(false)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .decorations(false)
            .shadow(false)
            .transparent(true)
            .skip_taskbar(true)
            .resizable(false)
            .build()?;
        a.get_window(b.label()).unwrap()
    };
    #[cfg(windows)]
    widget::install(&a, &bar)?;
    position(&a, false);
    let handle = a.clone();
    bar.on_window_event(move |e| match e {
        WindowEvent::Moved(p) => {
            #[cfg(windows)]
            if widget::dragging()||widget::resizing() {
                return;
            }
            remember_bar(&handle, p.x, p.y);
        }
        #[cfg(target_os = "macos")]
        WindowEvent::ScaleFactorChanged { .. } => position(&handle, false),
        _ => {}
    });
    if !smoke || interactive_test {
        set_strip(&a,true);
    }
    service(&a)?;
    if smoke && !interactive_test {
        log_test(&a, "native widget ready");
        thread::spawn(move || {
            for _ in 0..300 {
                let ready = a.state::<State>().bar.lock().unwrap()["r"].is_object();
                if ready {
                    expand(&a, "show");
                    break;
                }
                thread::sleep(Duration::from_millis(100));
            }
            thread::sleep(Duration::from_secs(45));
            log_test(&a, "FAIL: timeout");
            a.exit(2);
        });
    }
    Ok(())
}
#[cfg(test)]
mod dashboard_tests {
    use super::*;

    #[test]
    fn minimized_caption_never_overwrites_normal_or_maximized_geometry() {
        let mut bounds = json!({"x": -1465, "y": 4});
        record_bounds(&mut bounds, 1405., 846., false);
        let normal = bounds.clone();
        record_bounds(&mut bounds, 144., 17.5, false);
        assert_eq!(bounds, normal);
        record_bounds(&mut bounds, 1920., 1040., true);
        record_bounds(&mut bounds, 0., 0., false);
        assert_eq!(bounds, json!({"width":1405.0,"height":846.0,"max":true,"x":-1465,"y":4}));
        record_bounds(&mut bounds, MIN_WIDTH, MIN_HEIGHT, false);
        assert_eq!(bounds["width"], MIN_WIDTH);
        assert_eq!(bounds["height"], MIN_HEIGHT);
        assert_eq!(bounds["max"], false);
    }
}
fn main() {
    // The isolated smoke test has its own fixtures and WebView profile. Never
    // forward its CLI invocation to a user's already-running desktop instance.
    let builder = tauri::Builder::default();
    let builder = if std::env::args().any(|x| x == "--self-test") {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if app.try_state::<State>().is_some() && !args.iter().any(|x| x == "--autostart") {
                expand(app, "show");
            }
        }))
    };
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(
        tauri_plugin_autostart::Builder::new()
            .arg("--autostart")
            .app_name("Codex Quota")
            .build(),
    );
    builder
        .setup(setup)
        .invoke_handler(tauri::generate_handler![ui])
        .build(tauri::generate_context!())
        .expect("Codex Quota startup")
        .run(|a, e| match e {
            RunEvent::ExitRequested {
                code: None, api, ..
            } => api.prevent_exit(),
            RunEvent::Exit => {
                let s = a.state::<State>();
                s.closed.store(true, SeqCst);
                save_layout(a);
                *s.input.lock().unwrap() = None;
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => expand(a, "show"),
            _ => {}
        });
}
