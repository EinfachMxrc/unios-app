// SPDX-License-Identifier: AGPL-3.0-or-later
//! User-operated booking window, a fixed read-only availability query and a
//! booking request that only accepts an interval the provider offered moments before.
//! No exported cookies/HTML, remote IPC, click or form API.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;

const URL: &str = "https://meine-dienste.hs-coburg.de/raumbuchung";
const HOSTS: [&str; 2] = ["meine-dienste.hs-coburg.de", "myapps.hs-coburg.de"];
const LABEL: &str = "room-booking";
const ROOMS: [&str; 11] = [
    "4-030", "4-031", "4-032", "4-033", "4-034", "4-035", "4-036", "4-037", "4-038", "4-039",
    "5-U11a",
];
/// An offer can be booked only this long after the provider showed it.
const OFFER_TTL: Duration = Duration::from_secs(120);
static CHECK_ACTIVE: AtomicBool = AtomicBool::new(false);
static CHECK_ID: AtomicU64 = AtomicU64::new(0);
static LAST_CHECK: Mutex<Option<Instant>> = Mutex::new(None);
static OFFERS: Mutex<Vec<(BookingOffer, Instant)>> = Mutex::new(Vec::new());

struct CheckGuard;
impl Drop for CheckGuard {
    fn drop(&mut self) {
        CHECK_ACTIVE.store(false, Ordering::SeqCst);
    }
}

fn allowed_navigation(url: &tauri::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port_or_known_default() == Some(443)
        && url.host_str().is_some_and(|host| {
            host == "hs-coburg.de"
                || host.ends_with(".hs-coburg.de")
                || host == "login.microsoftonline.com"
        })
}

fn booking_window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, String> {
    let window = app
        .get_webview_window(LABEL)
        .ok_or("booking-window-closed")?;
    let url = window.url().map_err(|_| "booking-window-closed")?;
    if !url.host_str().is_some_and(|host| HOSTS.contains(&host))
        || !allowed_navigation(&url)
        || !(url.path() == "/raumbuchung" || url.path().starts_with("/raumbuchung/"))
    {
        return Err("booking-login-required".into());
    }
    Ok(window)
}

#[tauri::command]
pub async fn open_room_booking(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        window.show().map_err(|_| "booking-window-closed")?;
        return window
            .set_focus()
            .map_err(|_| "booking-window-closed".into());
    }
    let target = tauri::Url::parse(URL).map_err(|_| "booking-address-invalid")?;
    let popup_handle = app.clone();
    let window = tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::External(target))
        .title("Raumbuchung · Hochschule Coburg")
        .inner_size(1050.0, 800.0)
        .on_navigation(allowed_navigation)
        .on_new_window(move |target, _| {
            if allowed_navigation(&target) {
                let handle = popup_handle.clone();
                std::thread::spawn(move || {
                    if let Some(window) = handle.get_webview_window(LABEL) {
                        let _ = window.navigate(target);
                    }
                });
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .build()
        .map_err(|_| "booking-window-failed")?;
    // Closing only hides the window, so the sign-in stays usable for the overview until UniOS quits.
    let hidden = window.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = hidden.hide();
        }
    });
    Ok(())
}

/// Whether the booking window is open and shows the signed-in booking pages. No request is sent.
#[tauri::command]
pub fn room_booking_status(app: tauri::AppHandle) -> &'static str {
    match booking_window(&app) {
        Ok(_) => "ready",
        Err(error) if error == "booking-window-closed" => "closed",
        Err(_) => "login-required",
    }
}

#[derive(serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookingSelection {
    day: String,
    persons: u32,
    start_time: String,
    duration: u32,
    room: String,
}

/// One room, a start in Unix seconds and a duration in minutes, exactly as the provider linked it.
#[derive(serde::Deserialize, serde::Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct BookingOffer {
    room: String,
    from: i64,
    duration: u32,
}

fn now_epoch() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs() as i64)
}

fn offer_valid(offer: &BookingOffer, now: i64) -> bool {
    ROOMS.contains(&offer.room.as_str())
        && offer.from % 1800 == 0
        && (30..=180).contains(&offer.duration)
        && offer.duration % 30 == 0
        && offer.from > now - 1800
        && offer.from < now + 15 * 86_400
}

fn selection_valid(input: &BookingSelection) -> bool {
    // Bounds protect the bridge, not a claim about official room capacity/hours.
    let day = input.day.as_bytes();
    day.len() == 10
        && day[4] == b'-'
        && day[7] == b'-'
        && day
            .iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
        && input.day[0..4].parse::<i32>().ok().is_some_and(|year| {
            input.day[5..7]
                .parse::<u8>()
                .ok()
                .and_then(|month| time::Month::try_from(month).ok())
                .zip(input.day[8..10].parse::<u8>().ok())
                .is_some_and(|(month, date)| {
                    time::Date::from_calendar_date(year, month, date).is_ok()
                })
        })
        && input.persons > 0
        && input.persons <= 1000
        && (30..=180).contains(&input.duration)
        && input.duration % 30 == 0
        && (480..=1290)
            .step_by(30)
            .any(|n| input.start_time == format!("{:02}:{:02}", n / 60, n % 60))
        && (input.room.is_empty() || ROOMS.contains(&input.room.as_str()))
}

fn remember_offer(result: &serde_json::Value, now: Instant) {
    if result.get("status").and_then(|status| status.as_str()) != Some("offered") {
        return;
    }
    let Some(offer) = result
        .get("offer")
        .and_then(|offer| serde_json::from_value::<BookingOffer>(offer.clone()).ok())
        .filter(|offer| offer_valid(offer, now_epoch()))
    else {
        return;
    };
    if let Ok(mut offers) = OFFERS.lock() {
        offers.retain(|(known, seen)| known != &offer && now.duration_since(*seen) < OFFER_TTL);
        offers.push((offer, now));
        let excess = offers.len().saturating_sub(64);
        offers.drain(..excess);
    }
}

/// Removes and confirms a recent provider offer, so every booking needs its own fresh check.
fn take_offer(offer: &BookingOffer, now: Instant) -> bool {
    let Ok(mut offers) = OFFERS.lock() else {
        return false;
    };
    offers.retain(|(_, seen)| now.duration_since(*seen) < OFFER_TTL);
    match offers.iter().position(|(known, _)| known == offer) {
        Some(index) => {
            offers.remove(index);
            true
        }
        None => false,
    }
}

/// One request at a time, at least one second apart, including callers outside the React flow.
async fn acquire() -> Result<CheckGuard, String> {
    if CHECK_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("booking-check-busy".into());
    }
    let guard = CheckGuard;
    tauri::async_runtime::spawn_blocking(|| {
        let mut last = LAST_CHECK.lock().map_err(|_| "booking-check-busy")?;
        if let Some(previous) = *last {
            std::thread::sleep(Duration::from_secs(1).saturating_sub(previous.elapsed()));
        }
        *last = Some(Instant::now());
        Ok::<_, &str>(())
    })
    .await
    .map_err(|_| "booking-check-busy")?
    .map_err(str::to_owned)?;
    Ok(guard)
}

/// A synchronous start/poll/stop protocol works on all WebViews without Promise serialization.
async fn run_fixed_script(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
    source: &str,
    payload: &str,
) -> Result<serde_json::Value, String> {
    let id = CHECK_ID.fetch_add(1, Ordering::SeqCst) + 1;
    let call = |mode: &str| format!("({})({}, {}, \"{}\")", source, payload, id, mode);
    let result = async {
        let mut result = crate::portal_crawl::run_json(window, &call("start")).await?;
        let deadline = Instant::now() + Duration::from_secs(12);
        while result.get("status").and_then(|status| status.as_str()) == Some("pending") {
            if Instant::now() >= deadline {
                return Err("booking-check-timeout".to_string());
            }
            tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(100)))
                .await
                .map_err(|_| "booking-page-unreadable")?;
            booking_window(app)?;
            result = crate::portal_crawl::run_json(window, &call("poll")).await?;
        }
        Ok(result)
    }
    .await;
    let _ = crate::portal_crawl::run_json(window, &call("stop")).await;
    result
}

/// Only the HAR-verified availability GET is fetched in the user's signed-in window.
#[tauri::command]
pub async fn check_room_availability(
    app: tauri::AppHandle,
    selection: BookingSelection,
) -> Result<serde_json::Value, String> {
    if !selection_valid(&selection) {
        return Err("booking-selection-invalid".into());
    }
    let _guard = acquire().await?;
    let window = booking_window(&app)?;
    let payload = serde_json::to_string(&selection).map_err(|_| "booking-selection-invalid")?;
    let result = run_fixed_script(
        &app,
        &window,
        include_str!("room_availability.js"),
        &payload,
    )
    .await
    // Keep the bridge's own codes (timeout, sign-in); script/WebView errors stay generic.
    .map_err(|error| {
        if error.starts_with("booking-") {
            error
        } else if error.contains("did not answer in time") {
            "booking-window-timeout".to_string()
        } else {
            "booking-page-unreadable".to_string()
        }
    })?;
    remember_offer(&result, Instant::now());
    Ok(result)
}

/// Books exactly one interval the provider offered within the last two minutes.
/// Once the request may have reached the provider, failures are reported as `unknown`, never as "not booked".
#[tauri::command]
pub async fn book_room(
    app: tauri::AppHandle,
    offer: BookingOffer,
) -> Result<serde_json::Value, String> {
    if !offer_valid(&offer, now_epoch()) {
        return Err("booking-selection-invalid".into());
    }
    let _guard = acquire().await?;
    let window = booking_window(&app)?;
    if !take_offer(&offer, Instant::now()) {
        return Err("booking-offer-stale".into());
    }
    let payload = serde_json::to_string(&offer).map_err(|_| "booking-selection-invalid")?;
    match run_fixed_script(&app, &window, include_str!("room_book.js"), &payload).await {
        Ok(result) => Ok(result),
        Err(_) => Ok(serde_json::json!({ "status": "unknown" })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_excludes_impostors_and_unsecured_pages() {
        for url in [
            URL,
            "https://login.microsoftonline.com/test",
            "https://sso.hs-coburg.de/",
        ] {
            assert!(allowed_navigation(&tauri::Url::parse(url).unwrap()));
        }
        for url in [
            "http://myapps.hs-coburg.de/raumbuchung",
            "https://hs-coburg.de.evil.test/",
            "https://evilhs-coburg.de/",
            "https://localhost/",
            "https://user@myapps.hs-coburg.de/",
            "https://myapps.hs-coburg.de:8443/",
        ] {
            assert!(!allowed_navigation(&tauri::Url::parse(url).unwrap()));
        }
    }

    #[test]
    fn selection_rejects_arbitrary_script_inputs() {
        let mut input = BookingSelection {
            day: "2026-10-05".into(),
            persons: 2,
            start_time: "09:00".into(),
            duration: 90,
            room: "4-031".into(),
        };
        assert!(selection_valid(&input));
        input.day = "2026-02-30".into();
        assert!(!selection_valid(&input));
        input.day = "2026-10-05".into();
        input.room = "'); document.forms[0].submit(); ('".into();
        assert!(!selection_valid(&input));
        input.room = "4-033".into();
        assert!(selection_valid(&input));
    }

    fn offer(room: &str, from: i64, duration: u32) -> BookingOffer {
        BookingOffer {
            room: room.into(),
            from,
            duration,
        }
    }

    #[test]
    fn offers_must_be_real_half_hour_intervals_within_two_weeks() {
        let now = 1_797_000_000;
        assert!(offer_valid(&offer("4-039", 1_797_015_600, 30), now));
        assert!(!offer_valid(&offer("4-039", 1_797_015_601, 30), now));
        assert!(!offer_valid(&offer("4-039", 1_797_015_600, 45), now));
        assert!(!offer_valid(&offer("4-039", 1_797_015_600, 210), now));
        assert!(!offer_valid(&offer("../x", 1_797_015_600, 30), now));
        assert!(!offer_valid(
            &offer("4-039", now - now % 1800 - 3600, 30),
            now
        ));
        assert!(!offer_valid(&offer("4-039", now + 16 * 86_400, 30), now));
    }

    #[test]
    fn a_booking_consumes_one_fresh_matching_offer() {
        let from = now_epoch() / 1800 * 1800 + 86_400;
        let result = serde_json::json!({
            "status": "offered",
            "offer": { "room": "4-038", "from": from, "duration": 60 }
        });
        let seen = Instant::now();
        remember_offer(&result, seen);
        assert!(!take_offer(&offer("4-038", from, 90), seen));
        assert!(!take_offer(&offer("4-038", from, 60), seen + OFFER_TTL));
        remember_offer(&result, seen);
        assert!(take_offer(&offer("4-038", from, 60), seen));
        assert!(!take_offer(&offer("4-038", from, 60), seen));
        remember_offer(
            &serde_json::json!({ "status": "unavailable", "offer": result["offer"] }),
            seen,
        );
        assert!(!take_offer(&offer("4-038", from, 60), seen));
    }
}
