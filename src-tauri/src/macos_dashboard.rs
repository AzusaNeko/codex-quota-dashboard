//! AppKit integration for the on-demand dashboard only. The menu bar and
//! floating window never opt into this code, or into the dashboard material.
use objc2::{rc::Retained, MainThreadMarker};
use objc2_app_kit::{
    NSTitlebarSeparatorStyle, NSWindow, NSWindowButton, NSWindowStyleMask, NSWindowTitleVisibility,
    NSWorkspace,
};
use objc2_foundation::{ns_string, NSUserDefaults};
use serde_json::{json, Value};
use tauri::{Manager, WebviewWindow};
use window_vibrancy::{apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial};

fn native(window: &WebviewWindow) -> Option<Retained<NSWindow>> {
    let _main = MainThreadMarker::new()?;
    let ptr = window.ns_window().ok()?.cast::<NSWindow>();
    // SAFETY: Tauri returns this webview window's NSWindow. Retain it only
    // within this main-thread callback; never store a handle across reopen.
    unsafe { Retained::retain(ptr) }
}

fn metrics(ns: &NSWindow) -> Value {
    let workspace = NSWorkspace::sharedWorkspace();
    let fullscreen = ns.styleMask().contains(NSWindowStyleMask::FullScreen);
    // Convert both rectangles to NSWindow coordinates (points, origin at
    // bottom left). Button superviews may be flipped and can move on zoom.
    let mut right = 0.0_f64;
    let mut bottom = 0.0_f64;
    let mut buttons = 0;
    if let Some(view) = ns.contentView() {
        let area = view.convertRect_toView(view.bounds(), None);
        for kind in [
            NSWindowButton::CloseButton,
            NSWindowButton::MiniaturizeButton,
            NSWindowButton::ZoomButton,
        ] {
            if let Some(button) = ns.standardWindowButton(kind) {
                buttons += 1;
                if fullscreen || button.isHiddenOrHasHiddenAncestor() {
                    continue;
                }
                let rect = button.convertRect_toView(button.bounds(), None);
                let x = rect.origin.x + rect.size.width - area.origin.x;
                let y = area.origin.y + area.size.height - rect.origin.y;
                if x.is_finite() && y.is_finite() && x > 0. && y > 0. && y < 96. {
                    right = right.max(x);
                    bottom = bottom.max(y);
                }
            }
        }
    }
    json!({
        "right": right.ceil(), "bottom": bottom.ceil(), "fullscreen": fullscreen,
        "active": ns.isKeyWindow(),
        "solid": workspace.accessibilityDisplayShouldReduceTransparency(),
        "contrast": workspace.accessibilityDisplayShouldIncreaseContrast(),
        "reduced": workspace.accessibilityDisplayShouldReduceMotion(),
        "buttons": buttons,
        "overlay": ns.styleMask().contains(NSWindowStyleMask::FullSizeContentView)
            && ns.titleVisibility() == NSWindowTitleVisibility::Hidden
            && ns.titlebarAppearsTransparent() && ns.title().to_string() == super::TITLE,
    })
}

pub fn update(window: WebviewWindow, initial: bool) -> Result<Value, String> {
    let app = window.app_handle().clone();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Some(ns) = native(&window) {
            if initial {
                ns.setTitlebarSeparatorStyle(NSTitlebarSeparatorStyle::None);
            }
            let mut info = metrics(&ns);
            if initial {
                // A renderer reload must not insert a second effect view.
                // Material follows NSWindow activation. The main pane always
                // paints opaquely, as does the sidebar on failure or opt-out.
                let _ = clear_vibrancy(&window);
                let applied = apply_vibrancy(&window, NSVisualEffectMaterial::Sidebar, None, None);
                info["material"] = json!(applied.is_ok());
                if handle.state::<super::State>().smoke {
                    super::log_test(&handle, &format!("AppKit dashboard {info}"));
                }
            }
            let _ = window.eval(format!("window.__quotaMacLayout?.({info})"));
        }
        // The Mac stylesheet is already in the initial HTML. A missing
        // native effect must never prevent opening a usable solid window.
        if initial {
            super::show_ready(&handle);
            super::log_test(&handle, "dashboard ready");
        }
    })
    .map_err(|e| e.to_string())?;
    Ok(Value::Null)
}

pub fn double_click(window: WebviewWindow) -> Result<Value, String> {
    let app = window.app_handle().clone();
    app.run_on_main_thread(move || {
        let Some(ns) = native(&window) else { return };
        if ns.styleMask().contains(NSWindowStyleMask::FullScreen) || ns.isMiniaturized() {
            return;
        }
        // Read at the time of the click, not startup. Do not ask Tauri's
        // cross-platform drag region to unconditionally toggle maximize.
        let defaults = NSUserDefaults::standardUserDefaults();
        let action = defaults
            .stringForKey(ns_string!("AppleActionOnDoubleClick"))
            .map(|s| s.to_string());
        match action.as_deref() {
            Some("None") => {}
            Some("Minimize") => ns.performMiniaturize(None),
            None if defaults.boolForKey(ns_string!("AppleMiniaturizeOnDoubleClick")) => {
                ns.performMiniaturize(None)
            }
            // This resizable window has no application-defined standard
            // frame limit. AppKit's standard zoom fills the usable screen
            // and restores the user's frame on the next double click.
            Some("Maximize" | "Zoom" | "Fill") | None => ns.performZoom(None),
            _ => {}
        }
    })
    .map_err(|e| e.to_string())?;
    Ok(Value::Null)
}
