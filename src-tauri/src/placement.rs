//! Widget placement uses signed physical screen coordinates, including negative origins.
//! Always derive pixel dimensions from the logical preset, not the last monitor's pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Clone, Copy, Debug)]
pub struct Strip {
    pub feed: bool,
    pub compact: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct Screen {
    pub work: Frame,
    pub scale: f64,
}

impl Screen {
    pub fn on(monitor: &tauri::Monitor) -> Self {
        let area = monitor.work_area();
        Self {
            work: Frame {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width as i32,
                height: area.size.height as i32,
            },
            scale: monitor.scale_factor(),
        }
    }
    fn size(&self, bar: Strip) -> Option<(i32, i32)> {
        if self.work.width <= 8 || self.work.height <= 0 || !(0.5..=8.0).contains(&self.scale) {
            return None;
        }
        let width = match (bar.feed, bar.compact) {
            (true, true) => 659.,
            (true, false) => 904.,
            (false, true) => 541.,
            (false, false) => 761.,
        };
        let height = if bar.compact { 45. } else { 54. };
        Some((
            ((width * self.scale).round() as i32).min(self.work.width - 8),
            ((height * self.scale).round() as i32).min(self.work.height),
        ))
    }
    fn fit(&self, mut frame: Frame) -> Frame {
        frame.x = frame.x.clamp(
            self.work.x,
            self.work.x.saturating_add(self.work.width - frame.width),
        );
        frame.y = frame.y.clamp(
            self.work.y,
            self.work.y.saturating_add(self.work.height - frame.height),
        );
        frame
    }
    pub fn restore(&self, bar: Strip, point: Option<(i32, i32)>) -> Option<Frame> {
        let (width, height) = self.size(bar)?;
        let (x, y) = point.unwrap_or_else(|| {
            (
                self.work.x + self.work.width - width - (20. * self.scale).round() as i32,
                self.work.y + (64. * self.scale).round() as i32,
            )
        });
        Some(self.fit(Frame {
            x,
            y,
            width,
            height,
        }))
    }
    #[cfg(any(windows, test))]
    pub fn drag(
        &self,
        bar: Strip,
        point: (i32, i32),
        grip: (f64, f64),
        drop: bool,
    ) -> Option<Frame> {
        let (width, height) = self.size(bar)?;
        let frame = Frame {
            x: point.0 - (width as f64 * grip.0.clamp(0., 1.)).round() as i32,
            y: point.1 - (height as f64 * grip.1.clamp(0., 1.)).round() as i32,
            width,
            height,
        };
        Some(if drop { self.fit(frame) } else { frame })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const MAIN: Screen = Screen {
        work: Frame {
            x: 0,
            y: 0,
            width: 2880,
            height: 1704,
        },
        scale: 2.,
    };
    const LEFT: Screen = Screen {
        work: Frame {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1032,
        },
        scale: 1.,
    };
    const NORMAL: Strip = Strip {
        feed: true,
        compact: false,
    };
    #[test]
    fn pointer_anchor_and_negative_coordinates() {
        assert_eq!(
            LEFT.drag(NORMAL, (-1000, 480), (0.5, 0.5), true),
            Some(Frame {
                x: -1452,
                y: 453,
                width: 904,
                height: 54
            })
        );
        assert_eq!(
            MAIN.drag(NORMAL, (1450, 300), (0.5, 0.5), true),
            Some(Frame {
                x: 546,
                y: 246,
                width: 1808,
                height: 108
            })
        );
        let before = MAIN.drag(NORMAL, (5, 900), (0.1, 0.5), false).unwrap();
        assert_eq!(before.x, -176);
        assert_eq!(MAIN.drag(NORMAL, (5, 900), (0.1, 0.5), true).unwrap().x, 0);
    }
    #[test]
    fn offscreen_taskbar_and_monitor_removal() {
        let r = LEFT.drag(NORMAL, (-1919, 1079), (0.8, 0.5), true).unwrap();
        assert_eq!((r.x, r.y), (-1920, 978));
        assert_eq!(MAIN.restore(NORMAL, Some((-1233, 506))).unwrap().x, 0);
        let above = Screen {
            work: Frame {
                x: 40,
                y: -1440,
                width: 2520,
                height: 1440,
            },
            scale: 1.5,
        };
        assert_eq!(
            above.restore(NORMAL, Some((-4000, -2500))).unwrap(),
            Frame {
                x: 40,
                y: -1440,
                width: 1356,
                height: 81
            }
        );
        assert_eq!(Screen { scale: 0., ..MAIN }.restore(NORMAL, None), None);
        assert_eq!(
            Screen {
                work: Frame {
                    width: 0,
                    ..MAIN.work
                },
                ..MAIN
            }
            .restore(NORMAL, None),
            None
        );
    }
    #[test]
    fn never_compound_scale_changes() {
        for (feed, compact, w, h) in [
            (true, true, 659, 45),
            (false, true, 541, 45),
            (true, false, 904, 54),
            (false, false, 761, 54),
        ] {
            let bar = Strip { feed, compact };
            for scale in [1., 1.25, 1.5, 1.75, 2., 2.5, 1., 2., 1.] {
                let screen = Screen { scale, ..MAIN };
                let rect = screen.drag(bar, (1200, 550), (0.4, 0.5), true).unwrap();
                assert_eq!(rect.width, (w as f64 * scale).round() as i32);
                assert_eq!(rect.height, (h as f64 * scale).round() as i32);
                assert_eq!(screen.restore(bar, Some((rect.x, rect.y))), Some(rect));
            }
        }
    }
}
