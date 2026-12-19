# Camp Level

Camp levelling on a phone using its own motion sensors: the lift needed at each wheel, pitch and roll, and LEVEL
within a set tolerance. Works for any car: enter its wheelbase and track on first open. A home-screen web page that
works offline once opened. Nothing leaves the phone; settings stay in the browser.

1. Open the page in Safari (iPhone) or Chrome (Android). On iPhone: Share > Add to Home Screen, then open it from
   the home-screen icon (it keeps its own settings, separate from Safari).
2. Enter the car's name, wheelbase and track (spec sheet or owner's manual). The phone can sit any way that stays
   put: flat, upright in a dash mount, or leaning. It works out the angle itself when you set camp level.
3. Tap Start and allow motion access.
4. Park where you call level (check with a spirit level), then Settings > Set camp level here.

Leveller presets: TRED GT Levelling Ramp (up to 110 mm), TRED GT Compact boards (62 / 84 mm), MAXTRAX MKII
(70 mm): makers' heights, so measure the real lift on your car if you can.

Profiles keep a camp level, levellers and car figures each. Settings > Share sends a code with the
profiles and levellers (not camp levels) to another phone.

Read-only advice on a screen. Check with a spirit level before you rely on it.

Maths check: `node test_level_core.js`. Fonts: Doto and Space Grotesk, SIL Open Font Licence (see `fonts/`).
