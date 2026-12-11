# Russtum Cards

Custom Lovelace cards for Home Assistant.

## Installation

Install via [HACS](https://hacs.xyz) by adding this repository as a custom frontend repository, then add the resource:

```yaml
url: /hacsfiles/russtum-cards/russtum-cards.js
type: module
```

---

## nas-card

Everything a NAS reports on one card, built around the **QNAP** integration but working with any NAS that exposes sensors:

- **Drive bays** with live / failed / offline state and **per-drive temperature**. Tap a bay for its **model and serial number**; hovering shows them too. Bays beyond the drive list show **Empty**.
- A **condition pill** with the worst thing going on: **Offline** › NAS status problem › drive not OK › volume nearly full › running hot › OK.
- **Temperature, CPU, memory** (with "0.31 / 0.98 GiB") and **uptime**.
- **One bar per volume**: "681 GiB of 991 GiB (69% · 310 GiB free)". Units come from each sensor (GiB, TiB, GB…) and sizes show in TiB from 1024 GiB. The bar turns amber at `volume_warn` and red at `volume_high`.
- **Network links** with live **↑ / ↓ speeds**, auto-scaled to B/s, KiB/s or MiB/s.

Tap any row to open its entity. State matching ignores capitalisation (`Up`, `OK`, `good`).

### Minimal config

```yaml
type: custom:nas-card
title: My NAS
total_drives: 4
drives:
  - entity: sensor.nas_drive_1_status
  - entity: sensor.nas_drive_2_status
```

### QNAP example

```yaml
type: custom:nas-card
title: My NAS
status_entity: sensor.mynas_status
total_drives: 4
live_states: [OK]
drives:
  - entity: sensor.mynas_smart_status_drive_0_1
    temperature_entity: sensor.mynas_temperature_drive_0_1
    name: Bay 1
  - entity: sensor.mynas_smart_status_drive_0_2
    temperature_entity: sensor.mynas_temperature_drive_0_2
    name: Bay 2
temperature_entity: sensor.mynas_system_temperature
cpu_entity: sensor.mynas_cpu_usage
memory_entity: sensor.mynas_memory_usage
memory_used_entity: sensor.mynas_memory_used
memory_size_entity: sensor.mynas_memory_size
uptime_entity: sensor.mynas_uptime
network_interfaces:
  - {entity: sensor.mynas_network_link_eth0, name: eth0, up_entity: sensor.mynas_network_up_eth0, down_entity: sensor.mynas_network_down_eth0}
  - {entity: sensor.mynas_network_link_eth1, name: eth1, up_entity: sensor.mynas_network_up_eth1, down_entity: sensor.mynas_network_down_eth1}
volumes:
  - {name: Media, used_pct_entity: sensor.mynas_volume_used_media, free_entity: sensor.mynas_free_space_media, size_entity: sensor.mynas_volume_size_media}
  - {name: Backups, used_pct_entity: sensor.mynas_volume_used_backups, free_entity: sensor.mynas_free_space_backups, size_entity: sensor.mynas_volume_size_backups}
```

### Options

| Option | Default | Description |
|---|---|---|
| `title` | `NAS` | Card title |
| `status_entity` | — | Overall NAS status; drives the pill and icon colour |
| `status_ok_states` | `online, running, active, ok, on, healthy, good, normal, ready` | Healthy status values |
| `status_warn_states` | `degraded, warning, degrading` | Shown amber. **Any other value is a problem** (red); `unavailable` / `unknown` show **Offline** |
| `total_drives` | number of drives | Bay count; extra bays show "Empty" |
| `live_states` | `active, on, ok, good, healthy, normal` | Drive states that count as healthy |
| `drives[]` | — | `entity` (status; its `Model` and `Serial #` attributes are shown), `name`, `temperature_entity` |
| `drive_entity_prefix` / `drive_entity_suffix` | — | Also add every entity matching this prefix / suffix |
| `drive_temp_warn` / `drive_temp_high` | `45` / `55` | Drive °C shown amber / red |
| `temperature_entity` | — | System temperature |
| `temperature_warn` / `temperature_high` | `60` / `75` | System °C shown amber / red |
| `cpu_entity`, `memory_entity` | — | Percent sensors |
| `memory_used_entity`, `memory_size_entity` | — | For the "used / size GiB" line (any byte unit) |
| `uptime_entity` | — | Seconds, a boot timestamp, or text |
| `volumes[]` | — | `name`, `used_pct_entity`, `free_entity`, `size_entity` (any of the last three; the rest is worked out) |
| `volume_warn` / `volume_high` | `80` / `90` | % used shown amber / red. Only `volume_high` raises the pill |
| `network_interfaces[]` | — | `entity` (link state), `name`, `up_entity`, `down_entity` (rate sensors, any unit; MiB/s assumed if none) |
| `network_entity_prefix` / `network_entity_suffix` | — | Also add every link entity matching these |
| `network_live_states` | `on, connected, up` | Link-up states |

### Drive bay states

| State | Colour | Meaning |
|---|---|---|
| In `live_states` | Green | Healthy |
| Any other state | Red | Failed / needs attention |
| `unavailable` / `unknown` | Orange | Offline |
| No entity | Grey, "Empty" | Empty bay |

The drive-health bar from earlier versions is gone: the summary line ("2 / 2 drives OK · 4 bays") and the condition pill replace it, and empty bays no longer count against health.

---

## ups-card

Displays UPS status, battery level, runtime remaining, and load for NUT-integrated devices.

### Minimal config

```yaml
type: custom:ups-card
title: Server UPS
status_entity: sensor.ups_status_data
battery_entity: sensor.ups_battery_charge
```

### Full config

```yaml
type: custom:ups-card
title: Server UPS

# NUT status entity (e.g. "OL", "OL CHRG", "OB LB")
status_entity: sensor.ups_status_data

# Battery charge percentage (0–100)
battery_entity: sensor.ups_battery_charge

# Runtime remaining in seconds — shown in header top-right
runtime_entity: sensor.ups_battery_runtime

# Load percentage (0–100)
load_entity: sensor.ups_load

# Thresholds (optional)
battery_low_threshold: 20   # % — battery bar turns red below this (default: 20)
load_warn_threshold: 80     # % — load bar turns red above this (default: 80)
```

### NUT status codes

Compound status strings like `"OL CHRG"` are parsed automatically — the most critical code takes priority.

| Code | Label | Colour |
|---|---|---|
| `OL` | Online | Green |
| `OB` | On Battery | Orange |
| `LB` | Low Battery | Red |
| `RB` | Replace Battery | Red |
| `CHRG` | Charging | Blue |
| `DISCHRG` | Discharging | Orange |
| `BYPASS` | Bypass | Orange |
| `CAL` | Calibrating | Blue |
| `OFF` | Offline | Grey |
| `OVER` | Overloaded | Red |
| `TRIM` | Trimming Voltage | Orange |
| `BOOST` | Boosting Voltage | Orange |
| `FSD` | Forced Shutdown | Red |

---

## media-server-card

Displays Radarr/Sonarr queue and library counts, disk space, Jellyfin active clients, and qBittorrent transfer speeds/totals.

### Minimal config

```yaml
type: custom:media-server-card
title: Media Server
radarr_movies_entity: sensor.radarr_movie_count
sonarr_series_entity: sensor.sonarr_series_count
```

### Full config

```yaml
type: custom:media-server-card
title: Media Server

# Radarr
radarr_movies_entity: sensor.radarr_movie_count   # total movies in library
radarr_queue_entity: sensor.radarr_queue_count     # items currently downloading

# Sonarr
sonarr_series_entity: sensor.sonarr_series_count  # total series in library
sonarr_queue_entity: sensor.sonarr_queue_count     # items currently downloading

# Disk space
# Set the total as a static value (preferred)
disk_free_entity: sensor.nas_disk_free
disk_total: 10.9          # static number — no entity needed
disk_total_unit: TB       # B / KB / MB / GB / TB / GiB / TiB (default: TB)
# Option B — provide a used-% entity instead (0–100)
disk_used_pct_entity: sensor.nas_disk_usage_percent

# Jellyfin — active client count shown as a badge in the header
jellyfin_clients_entity: sensor.jellyfin_active_clients

# qBittorrent
qbit_download_speed_entity: sensor.qbittorrent_download_speed
qbit_upload_speed_entity: sensor.qbittorrent_upload_speed
qbit_download_total_entity: sensor.qbittorrent_all_time_download
qbit_upload_total_entity: sensor.qbittorrent_all_time_upload
```

All sections are optional — omit any entity and that section is hidden. Speed and storage values are auto-scaled (B → KB → MB → GB → TB) based on the entity's `unit_of_measurement` attribute.

### Queue colour

| Queue value | Colour |
|---|---|
| 0 | Green |
| > 0 | Orange |

---

## minecraft-card

Displays Minecraft server status, player count, latency, version, MOTD, and an online player list.

Works with the [Minecraft Server integration](https://www.home-assistant.io/integrations/minecraft_server/) or any custom integration that exposes server data as sensors.

### Minimal config

```yaml
type: custom:minecraft-card
title: My Minecraft Server
status_entity: binary_sensor.minecraft_server_status
players_entity: sensor.minecraft_server_players_online
```

### Full config

```yaml
type: custom:minecraft-card
title: My Minecraft Server

# Icon shown in the header (default: mdi:minecraft)
icon: mdi:minecraft

# Server online/offline — binary_sensor (on/off) or a text sensor
status_entity: binary_sensor.minecraft_server_status

# States that count as online for text sensors (default: on, true, online, connected)
online_states:
  - on
  - connected

# Current player count
players_entity: sensor.minecraft_server_players_online

# Maximum player slots (optional — shows "2 / 20" format when set)
max_players_entity: sensor.minecraft_server_players_max

# Latency in ms — shown as a signal icon top-right (optional)
latency_entity: sensor.minecraft_server_latency

# Server version string e.g. "Paper 1.21.11" (optional)
version_entity: sensor.minecraft_server_edition

# Message of the Day — shown as a subtitle below the server name (optional)
motd_entity: sensor.minecraft_server_motd

# Player list — JSON array ["Steve","Alex"] or comma-separated string (optional)
# Shows player chips with colour-coded avatars when online
player_list_entity: sensor.minecraft_server_players_list
```

### Features

- **Pulsing green dot** when online, red when offline
- **Latency signal icon** with colour coding: green ≤30ms, blue ≤80ms, orange ≤150ms, red >150ms
- **Player chips** with deterministic avatar colours based on username — only shown when server is online and list is non-empty
- **Accent bar** at the bottom of the header changes colour with server state (green/red/grey)

---

## Printer Card

A picture of a colour laser all-in-one with live toner levels in its front window, the printer status on its screen, and warnings drawn on the part that needs attention (door, paper tray, output slot). Page counts and part life sit below.

Built for the [Brother integration](https://www.home-assistant.io/integrations/brother/), but works with any printer whose entity IDs end the same way (or set each entity by hand).

```yaml
type: custom:printer-card
device_id: <pick the printer in the visual editor>
# or, without a device:
entity_prefix: mfc_l3780cdw   # finds sensor.mfc_l3780cdw_black_toner, etc.

# Optional
title: Office Printer         # defaults to the device name
toner_low: 15                 # toner % that counts as low (default 15)
part_low: 20                  # drum / belt / fuser % that counts as low (default 20)
hide_pages: false
hide_parts: false
black_toner_entity: sensor.x  # override any entity: <key>_entity
```

### Features

- **Toner window** — C/M/Y/K levels fill from the bottom; a low cartridge pulses red
- **Screen** shows the printer status and message (Idle · Sleep, Printing, Error…), coloured by state, with a paper sheet feeding out while printing
- **Problem overlays** — door open, paper jam and no paper are drawn on the printer itself
- **Page tiles** — B/W, colour, duplex and total pages
- **Part life** — all four drums in one row, belt unit, fuser and paper feed kit
- **Alert chips** in the header, or "No issues" when everything is fine

---

## Active Media Card

Shows only the media players that are doing something, with artwork, a live progress bar and play/skip/volume controls. When nothing plays it shrinks to one line, or hides.

```yaml
type: custom:active-media-card
title: Now Playing
hide_when_empty: false
players:
  - entity: media_player.family_room_apple_tv
    name: Family Room
  - entity: media_player.bedroom_speaker
    name: Sonos Beam
    hide_paused: true
    hide_when_active: [media_player.xboxone, media_player.bedroom_tv]
```

---

## Security Overview Card

Alarm state, locks, doors and windows, motion and leaks in one card. Sensors are grouped by device class; motion tiles glow when active and fade over two hours. A **Batteries** tab finds each sensor's battery from its device. `compact: true` shows only what needs attention, for the Home page.

```yaml
type: custom:security-card
alarm_entity: alarm_control_panel.alarmo
locks: [lock.touchscreen_deadbolt_z_wave_plus]
sensors:
  - entity: binary_sensor.konnected_front_door_zone_1
    name: Front Door
  - entity: binary_sensor.kitchen_motion
    name: Kitchen
compact: false
recent_minutes: 5
```

---

## Parcel Card

Packages from the Parcel integration with a carrier badge, a four-step progress track, the latest scan and the expected delivery day. Tap a package for its history and to copy the tracking number.

```yaml
type: custom:parcel-card
entity: sensor.parcel_raw_shipment_data
show_delivered: false
hide_when_empty: true
```

---

## Flight Card

Tracked Flightradar24 flights: origin and destination with flags, the plane drawn at its real position along the route, and altitude, speed and arrival time (flagged when running late).

```yaml
type: custom:flight-card
entity: sensor.flightradar24_additional_tracked
units: both                  # both | metric | imperial
clear_entity: button.flightradar24_clear_additional_tracked
hide_when_empty: true
```

---

## EV Charger Card

The home charger and the car together: an animated charger → car link while energy flows, the car's battery with its charge limit, when it will be full, and power / today / this month / current-limit tiles (with +/-). Knows the difference between charging at home and at a public charger.

```yaml
type: custom:ev-charger-card
title: Garage EV Charger
charger_entity: switch.garage_charger
status_entity: sensor.garage_charger_status
power_entity: sensor.garage_charger_power_minute_average
energy_today_entity: sensor.garage_charger_energy_today
energy_month_entity: sensor.garage_charger_energy_this_month
current_limit_entity: number.garage_charger_current_limit
vehicle_name: My EV
battery_entity: sensor.my_ev_ev_battery_level
range_entity: sensor.my_ev_ev_range
charge_limit_entity: number.my_ev_ac_charging_limit
charging_entity: binary_sensor.my_ev_ev_battery_charge
plug_entity: binary_sensor.my_ev_ev_battery_plug
completion_entity: sensor.my_ev_charge_completed_time
duration_entity: sensor.my_ev_estimated_charge_duration
location_entity: device_tracker.my_ev_location          # optional
vehicle_power_entity: sensor.garage_charger_vehicle_power   # optional
```

When the car is charging somewhere else (it reports charging, the home charger isn't delivering power, and the car is away or the home charger says nothing is connected), the card says **Charging away** and shows where, using the car's own charging power, instead of drawing the home charger as active.

---

## Battery Card

Every device tracked by [Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes), found automatically: level, battery type and quantity, and how long since it was replaced, lowest first. A shopping list names the batteries to buy for the low ones, and **Replaced** (tap twice) marks a swap.

```yaml
type: custom:battery-card
sort: level          # level | replaced | name
only_low: false
exclude: [Kitchen Pico]
# Narrow it down (optional):
skip_security: true  # leave out motion/door/leak/smoke sensors, locks and alarms
manufacturers: [Signify, Lutron]
models: [dimmer, Aurora]
include: [Switch]    # device names to keep
```

---

## Komodo Card

Every server Komodo manages, found automatically: a status light, active alerts (disk, memory, CPU…), and CPU / memory / disk usage. Servers with problems sort first. The default compact layout is one row per server (hover a bar for free space); `layout: gauges` shows larger ring gauges.

```yaml
type: custom:komodo-card
layout: compact          # compact | gauges
warn: 80
critical: 90
exclude: [Homepage]      # optional
```

---

## Service Status Card

A status page. Every Uptime Kuma monitor is included automatically; add UptimeRobot, Ping or any other up/down sensor under `extra`. Each row has a status light, response time, a 24-hour history bar from Home Assistant's recorder, uptime (hover for 30-day and 1-year) and certificate expiry warnings.

```yaml
type: custom:service-status-card
title: Services
groups:
  - name: Self-hosted
    monitors: [Home Assistant, My Website, Jellyfin, Jellyseerr]
  - name: Internet
    monitors: [Google, Amazon, Cloudflare, Microsoft, Oracle, Bell]
extra:
  - entity: binary_sensor.minecraft_map_example_com
    name: Minecraft Map
    group: Self-hosted
```

---

## Home Assistant Health Card

A checklist for Home Assistant itself: backups (age, size, next run, failures), pending updates (core, add-ons, HACS, blueprints), Spook repairs, Watchman's missing entities with where they're referenced, and CPU / memory / disk / uptime. Everything is detected automatically.

```yaml
type: custom:ha-health-card
backup_max_age: 26     # hours
```

---

## Room Overview Card

One room in one compact card: its temperature and humidity (read from the thermostat when no sensors are given), a glow while someone is there, light tiles (tap to toggle, **drag sideways to dim**, hold for details), thermostat tiles with − / + (quick taps are batched into one change), and chips for everything else. Named `room-overview-card` so it never clashes with the popular HACS `room-card`.

```yaml
type: custom:room-overview-card
area: family_room                 # name and icon come from the area
lights: [light.family_room_lights]
climate: [climate.family_room_thermostat]
occupancy: [binary_sensor.family_room_motion]
entities:
  - entity: media_player.family_room_tv
    name: TV
    icon: mdi:television
  - entity: media_player.family_room_apple_tv
    name: Apple TV
    icon: mdi:apple

# A room with two thermostats and a link to its own dashboard:
type: custom:room-overview-card
name: Master Bedroom
icon: mdi:bed-king
navigate: /lovelace/master-bedroom
lights: [light.master_bedroom_lights]
climate: [climate.master_bedroom_thermostat, climate.ensuite_thermostat]
```

---

## Climate Overview Card

Every thermostat at a glance, grouped by HA floor: each room's temperature against its setpoint (with − / +), a flame while it heats, and rooms well over or under target tinted red or blue. The header sums it up ("2 heating · Avg 19.2° · Family Room +3.3°"). Thermostats are found automatically; low frost-protection setpoints are never flagged as too hot.

```yaml
type: custom:climate-overview-card
integration: mysa        # only Mysa thermostats (skips HomeKit duplicates)
floor: main_floor        # optional: one floor per card; omit for the whole house
tolerance: 1.5           # degrees off target before a room is flagged
ignore_below: 12         # setpoints under this are frost protection
exclude: []
exclude_sensors: []      # temperature sensors to leave out of the floor rows
hide_sensors: false
```

Under each floor, a row lists that floor's **plain temperature sensors** (motion, leak and multi-sensors) with their humidity when they have it, e.g. `🌡 Bar 17.7° · Bathroom 14.6° · Server Room 22.9°`. They're found automatically: sensor-only devices with a motion/leak/door-type sensor or humidity, in an area on that floor. Thermostats, cars, printers, a NAS and weather sensors stay out. Names drop "Motion", "Leak Sensor" and the floor's name. Pick them yourself with `sensors: [{entity, name}]`.

---

## Kitchen Card

Tonight's dinner, the week's meal plan and the shopping list. Mealie meal-plan calendars are found automatically; the list is any to-do entity (Grocy, Mealie, Shopping List, Bring!…) — tick items off, add new ones, clear the done ones. **Print** sends the open items to a receipt printer through a script.

```yaml
type: custom:kitchen-card
meal_calendars: [calendar.mealie_dinner, calendar.mealie_side]   # default: every Mealie calendar
shopping_list: todo.grocy_shopping_list                          # default: first Grocy / Mealie / Shopping List to-do
print_action: script.print_receipt                               # gets the text in its `message` field
print_meals: false                                               # also print the week's dinners
```

---

## Bin Day Card

The next pickup from [Waste Collection Schedule](https://github.com/mampfes/hacs_waste_collection_schedule) with icons for each bin, turning amber with **Put the bins out tonight** the evening before, then the next few pickups. WCS sensors are found automatically; a WCS calendar works too.

```yaml
type: custom:bin-day-card
highlight_from: 16       # hour the day before when the reminder starts
upcoming: 3              # later pickups listed
types:                   # optional overrides, matched by text in the pickup name
  - match: garbage
    name: Garbage
    icon: mdi:trash-can
    color: '#78909c'
```

---

## Travel Time Card

Drive times from [Waze Travel Time](https://www.home-assistant.io/integrations/waze_travel_time/) in one list: minutes now, the route and distance, and whether traffic is **usual, slow or heavy** compared with the same time of day over the last week (from recorder history). Give a destination an `arrive_by` and it says **Leave by 8:12**, turning amber 10 minutes out and red when it's time to go. Tap a destination to start navigation in Waze, Google Maps or Apple Maps. Waze sensors are found automatically.

```yaml
type: custom:travel-time-card
title: Travel times
entities:              # optional: default = every Waze Travel Time sensor
  - entity: sensor.home_to_mun
    name: MUN
    arrive_by: '08:30'
navigation: waze       # waze | google | apple | none
slow_pct: 15           # % over usual = slow
heavy_pct: 35          # % over usual = heavy
```

---

## Lights On Card

Only the lights that are on, as tiles: **tap to turn one off, drag sideways to dim, hold for details**, plus an **All off** button. Light Groups (one per room) are found automatically and " Lights" is dropped from their names; the card hides itself when everything is off. Replaces the usual auto-entities + template setup.

```yaml
type: custom:lights-on-card
source: groups        # groups (default) | all
exclude: ['light.*screen*']
columns: 2
sort: name            # name | brightness | recent
```

---

## Family Card

Everyone at a glance: photo with a coloured ring (home, in a zone, heading home, away), where they are and for how long ("At MUN · 25 min"), **Home in 8 min** when they're on their way back, their phone battery (red when low, green while charging), and **which car they're in** when a car tracker is next to them. Phone sensors are found automatically from iCloud3 or the Companion app. Tap opens a person's dashboard; hold can run any action.

```yaml
type: custom:family-card
title: Family
people:
  - entity: person.alex
    navigate: /lovelace/alex
cars:
  - entity: device_tracker.my_ev_location
    name: Car
hide_when_all_home: true
```

---

## Floor Lights Card

One floor's lights, room by room. Each room gets a light tile (**tap to toggle, drag sideways to dim, hold for details**), up to **four scene buttons** and any extra switches (a Christmas tree plug, outdoor outlets). The scene last turned on stays highlighted while the room's light is on, and scene names drop the room's name ("Movie Room Just Bar" → "Just Bar"). Rooms with only a light sit two to a row. The header counts what's on and has an **All off** for the floor.

```yaml
type: custom:floor-lights-card
title: Basement
icon: mdi:home-floor-b
rooms:
  - light: light.movie_room_lights
    scenes:                        # up to 4
      - scene.movie_room_bright
      - scene.movie_room_just_bar
      - scene.movie_room_regular_movie
      - entity: scene.movie_room_sync
        name: Hue Sync
        icon: mdi:television-ambient-light
  - light: light.office_lights
  - name: Basement Stairs
    light: light.basement_stairs_main_light
    switches: [switch.movie_room_cabinet]
```

---

## Vehicles Card

A compact garage: one row per car with a small **side-view drawing** in the car's colour, **battery and fuel bars**, total range (plus electric range for plug-in hybrids), and status badges for plugged in, unlocked, door/boot open, tyre pressure, low fuel and washer fluid. While charging, the car gets a pulsing bolt and a "Charging · 1h 35m left" line; away from home it shows the zone. Tap a car for its range history.

Kia/Hyundai cars (`kia_uvo`) are found automatically, so `type: custom:vehicles-card` on its own works. The body style is guessed from the model; override it, set the paint colour, or use your own picture:

```yaml
type: custom:vehicles-card
title: Garage
vehicles:
  - device: <device id>          # pick it in the editor
    name: Tucson PHEV
    body: suv                    # crossover | suv | large_suv | sedan | hatchback | truck | van
    color: '#8b1e1e'
  - device: <device id>
    color: white
  - device: <device id>
    image: /local/cars/santa-fe.png   # replaces the drawing
image_size: 120                  # photo width in px (default 120)
low: 20                          # bars turn red at 20%, amber at 40%
```

Other makes work by setting the entities yourself: `battery`, `fuel`, `range`, `ev_range`, `charging`, `plugged`, `charge_time`, `lock`, `tracker`.

---

## Internet Card

Download, upload and ping from the Speedtest.net integration, each with a **sparkline of the last 24 hours** (dotted line = average; hover for low/avg/high), an **Online / Offline** pill, your **external IP** (tap to copy), the server tested and how long ago, and a **⟳ button that runs a new test**. Speedtest sensors and `sensor.external_ip` are found automatically.

```yaml
type: custom:internet-card
connectivity: binary_sensor.modem_ping   # optional Online/Offline pill
plan_download: 500      # optional: under half of plan turns amber, under a quarter red
plan_upload: 50
high_ping: 100          # ms before ping turns amber (red at double)
hours: 24
```

---

## Theater Card

A home theater on one card. The top is a **screen**: what's playing on the active source with blurred artwork, progress, time left and play/pause, with a glow along the top edge while the projector is on. Below it:

- **Sources**: one tap turns on the projector and receiver, switches the receiver's input, wakes the player and runs the source's scene. The receiver input is matched by name if you leave it out ("Blu-ray" → "4K/UHD Blu-ray").
- **Activities** (optional): a row of big buttons that run your own **scenes or scripts**, e.g. a "Netflix night" script that turns everything on, dims the lights and opens Netflix. The last one run is highlighted.
- **Apps** (optional, per source): app buttons with brand colours, e.g. `apps: [Netflix, Prime, Fibe TV, Swiftfin, Spotify]`. Tapping one turns the room on to that source if needed, then opens the app on the player. The open app is highlighted; "Prime" finds "Prime Video".
- **Volume**: drag or tap the bar, −/+, mute; shown in dB for Denon/Marantz. A dropdown for your favourite **sound modes**.
- **Devices**: projector, receiver and each player with its state (input, app, playing). Tap for power, hold for details.
- **Lights**: the room light (tap toggles, drag dims), up to 4 scenes with the last one highlighted, and switches like Hue Sync.
- **Power**: starts the first source when everything's off; when on, tap twice to turn it all off (and run `off_scene`).

```yaml
type: custom:theater-card
title: Movie Room
projector: media_player.movie_room_projector
receiver: media_player.home_theater
sources:
  - name: Apple TV
    player: media_player.movie_room_apple_tv
    scene: scene.apple_tv
    apps: [Netflix, Prime Video, Fibe TV, Swiftfin, Spotify]
  - name: Blu-ray
    player: media_player.blu_ray_player
  - name: Bell TV
    player: media_player.fibetv
    icon: mdi:television-classic
activities:                     # your scenes / scripts
  - script.netflix_night
  - entity: scene.4k_3d_movie
    name: 3D Movie
    icon: mdi:video-3d
light: light.movie_room_hue
scenes: [scene.4k_3d_movie, scene.movie_room_sync]
switches: [switch.sync_box_light_sync]
off_scene: scene.movie_room_off
power_switches: [switch.sync_box_power]   # on with any source, off with "all off"
device_order: [Projector, Receiver]   # optional tile order (names or ids); default follows the signal: players → receiver → power_switches → projector
sound_modes: [MOVIE, MUSIC, STEREO, AUTO, DIRECT]
```

---

## Welcome Card

A greeting for the time of day (**"Good evening, Alex"**, from your Home Assistant user's first name), the **current weather** (condition icon, temperature, condition) with **today's high / low**, and an optional row of **navigation buttons**: rounded tiles with a tinted icon and a label. With `collapsible: true` a chevron folds the buttons away; that's remembered per browser, so no helper entity is needed. Tap the weather for its details.

Works with any theme, light or dark, and fits a phone-width column. No other custom cards needed.

```yaml
type: custom:welcome-card
weather: weather.home
collapsible: true
buttons:
  - {icon: mdi:home,       name: House,  color: blue,   navigation_path: /lovelace/rooms}
  - {icon: mdi:lightbulb,  name: Lights, color: yellow, navigation_path: /lovelace/lighting}
  - {icon: mdi:thermostat, name: Heat,   color: red,    navigation_path: /lovelace/climate}
  - {icon: mdi:shield,     name: Secure, color: green,  navigation_path: /lovelace/security}
  - {icon: mdi:nas,        name: Lab,    color: purple, navigation_path: /lovelace/servers}
```

| Option | Default | Description |
|---|---|---|
| `name` | your first name | Name in the greeting |
| `weather` | — | A `weather.*` entity. Shows icon, temperature and condition |
| `show_forecast` | `true` | Today's high / low (from `weather.get_forecasts`, refreshed every 30 min; skipped if the entity has no daily forecast) |
| `collapsible` | `false` | Chevron that folds the buttons away, remembered per browser |
| `buttons` | — | List of buttons, below |
| `buttons[].icon` | `mdi:gesture-tap` | Any icon, including custom icon sets |
| `buttons[].name` | — | Label under the tile |
| `buttons[].color` | `blue` | A named colour (see below) or hex like `"#ff8800"` |
| `buttons[].navigation_path` | — | Where a tap goes, e.g. `/lovelace/rooms` |
| `buttons[].tap_action` | — | Any HA tap action instead (`navigate`, `url`, `perform-action`, `more-info`, `toggle`, `none`) |

Greeting times: morning 5–12, afternoon 12–17, evening 17–22, night otherwise.

---

## Scenes Card

One row of **round, coloured buttons** with a label under each; tap one to activate it. Scenes have no on/off state, so the button **pulses** to confirm. Up to about eight fit across; on a narrow phone the row **scrolls sideways** (snapping, no scrollbar) instead of wrapping. Unavailable or missing entities are dimmed.

```yaml
type: custom:scenes-card
scenes:
  - {entity: scene.movie_room_energize,         name: Energize, icon: mdi:brightness-1, color: blue}
  - {entity: scene.movie_room_bright,           name: Warm,     icon: mdi:heat-wave,    color: red}
  - {entity: scene.movie_room_just_bar,         name: Bar,      icon: mdi:beer,         color: yellow}
  - {entity: scene.movie_room_regular_movie,    name: Movie,    icon: mdi:movie,        color: black}
  - {entity: scene.movie_room_forest_adventure, name: Forest,   icon: mdi:tree,         color: green}
  - {entity: scene.movie_room_city_of_love,     name: Love,     icon: mdi:heart,        color: pink}
```

| Option | Default | Description |
|---|---|---|
| `title` | — | Optional heading |
| `scenes` | required | List of buttons, below. A plain entity ID also works |
| `scenes[].entity` | required | A scene, script or any toggleable entity |
| `scenes[].name` | entity's name | Label under the button |
| `scenes[].icon` | entity's icon, else `mdi:palette` | Any icon, including custom sets such as `phu:` (custom-brand-icons) |
| `scenes[].color` | `blue` | A named colour (see below) or hex |
| `scenes[].tap_action` | activate | Any HA tap action. Default: `scene.turn_on`, `script.turn_on`, or toggle for other entities |

**Colours** (both cards): `blue, red, yellow, green, purple, pink, teal, orange, white, black, grey`, plus `amber, cyan, indigo, lime, brown, light-blue, light-green, deep-orange, deep-purple`. They use your theme's `--rgb-*-color` values when it sets them. `white` gets an outline and a dark icon so it shows on light themes; `black` gets an outline and a light icon so it shows on dark themes. Hex colours work too.

---

## Now Playing Card

**What's playing anywhere.** Every listed media player that is playing or paused, stacked in priority order: the first is a large **hero** row (blurred artwork, title, series / artist, room, progress bar, previous / play-pause / next when the player supports them), the rest are compact rows. Playing players come before paused ones. The card hides itself when nothing is playing.

It understands **JellyHA** user players (`title`, `image_url` / `backdrop_url`, `progress_percent`, position ticks, `device_name`, `user_name`) as well as Apple TV, Music Assistant, Sonos, Spotify, Cast, HEOS and Xbox players. Tap a row for its details; long-press (or Shift+Enter) opens `navigation_path`.

```yaml
type: custom:now-playing-card
entities:
  - media_player.jellyha_alex
  - media_player.jellyha_sam
  - media_player.family_room_apple_tv
  - media_player.movie_room_apple_tv
  - entity: media_player.home_theater_heos
    name: Movie Room
  - media_player.bedroom_speaker_ma
hide_when_idle: true
max_items: 3
navigation_path: /lovelace/media
```

| Option | Default | Description |
|---|---|---|
| `entities` | required | Media players in priority order. Plain IDs or `{entity, name}` (`name` = room label) |
| `hide_when_idle` | `true` | Hide the card when nothing is playing (always shown in the editor) |
| `max_items` | `3` | Rows shown |
| `navigation_path` | — | Long-press target |
| `title` | — | Optional heading |

---

## Media Shelf Card

Poster rows that scroll sideways (with snap) for a Media tab, plus optional header chips. Each row has a `source`:

- **`jellyfin_browse`**: HA's media browser on a media player, by default JellyHA's `media_player.jellyha_library_browser`. The folders JellyHA exposes are `jellyha://recent` (Recently added), `jellyha://movies`, `jellyha://series` and `jellyha://favorites`. JellyHA has **no "Continue watching" folder**. Episode titles like "Show S01E02 - Name" are split into title and subtitle. Refreshed every 15 minutes.
- **`calendar`**: `calendar.get_events` over the next `days` (default 7), merged and sorted, e.g. Radarr and Sonarr for **Coming this week**. Calendars carry no artwork, so these tiles get a generated poster. Refreshed every 30 minutes.

```yaml
type: custom:media-shelf-card
chips:
  - {entity: sensor.overseerr_processing_requests, name: Processing, icon: mdi:progress-download}
  - {entity: sensor.overseerr_pending_requests, name: Pending, icon: mdi:clock-outline}
rows:
  - title: Recently added
    source: jellyfin_browse
    media_content_id: jellyha://recent
    media_content_type: channels
  - title: Coming this week
    source: calendar
    entities: [calendar.radarr, calendar.sonarr]
    days: 7
  - title: Favourites
    source: jellyfin_browse
    media_content_id: jellyha://favorites
```

| Option | Default | Description |
|---|---|---|
| `rows[].title` | — | Row heading |
| `rows[].source` | `jellyfin_browse` | `jellyfin_browse` or `calendar` |
| `rows[].entity` | `media_player.jellyha_library_browser` | Player to browse |
| `rows[].media_content_id` / `media_content_type` | root | Folder to show (see the IDs above) |
| `rows[].entities` | — | Calendars, for `calendar` rows |
| `rows[].days` | `7` | Days ahead, for `calendar` rows |
| `rows[].limit` | `20` | Most posters per row |
| `rows[].tap_action` | more-info | Any HA tap action. Default: more-info on the row's player or calendar |
| `chips` | — | Header chips: `{entity, name, icon}` |
| `poster_width` | `112` | Poster width in px |
| `title` | — | Optional heading |

---

## Room Remote Card

A phone-first remote for a media room, built for the dark: big touch targets and an optional **dimmed, low-contrast** look. From the top:

- **Now playing** on the room's player: poster, title, progress and time left.
- **Status chips** (receiver input, Blu-ray / Fibe active…). Tap for details.
- **Selects as segmented pills**, e.g. the projector's input, aspect, colour mode and lamp mode. They dim while the projector is off and its selects are unavailable.
- **Action buttons**: presses a `button`, runs a `script` or `scene`, toggles anything else. A running script is highlighted.
- **Scenes strip**: the Scenes card, built in.
- **D-pad** with OK, plus Menu / Home / Play-pause, sent with `remote.send_command`. Arrows repeat while held.

```yaml
type: custom:room-remote-card
title: Movie Room
media_player: media_player.movie_room_apple_tv
remote: remote.movie_room_apple_tv
dark_mode_dim: true
status:
  - media_player.home_theater
  - {entity: binary_sensor.movie_room_blu_ray_active, name: Blu-ray}
  - {entity: binary_sensor.movie_room_fibe_active, name: Fibe}
selects:
  - {entity: select.movie_room_projector_input, name: Input}
  - {entity: select.movie_room_projector_aspect, name: Aspect}
  - {entity: select.movie_room_projector_color_mode, name: Colour}
  - {entity: select.movie_room_projector_lamp_mode, name: Lamp}
buttons:
  - {entity: script.movie_room_watch, name: Watch, icon: mdi:play}
  - {entity: button.movie_room_projector_switch_to_hdmi1, name: HDMI 1, icon: mdi:video-input-hdmi}
  - {entity: script.movie_room_off, name: All off, icon: mdi:power}
scenes:
  - {entity: scene.movie_room_regular_movie, name: Movie, icon: mdi:movie, color: black}
  - {entity: scene.movie_room_just_bar, name: Bar, icon: mdi:beer, color: yellow}
```

| Option | Default | Description |
|---|---|---|
| `media_player` | `media_player.movie_room_apple_tv` | Now-playing source |
| `remote` | — | Remote for the D-pad (hidden without one) |
| `dark_mode_dim` | `false` | Lower contrast and saturation |
| `status` | — | Entities shown as chips: IDs or `{entity, name, icon}` |
| `selects` | — | `select` entities shown as pills: IDs or `{entity, name}` |
| `buttons` | — | `{entity, name, icon, tap_action}` |
| `scenes` | — | Same format as the Scenes card |
| `commands` | Apple TV names | Override command names: `up, down, left, right, select, menu, home, play_pause` |
| `title` | — | Optional heading |

The Scenes card also takes `embedded: true` (no card frame), which this card uses for its scenes strip.

---

## Jellyfin Stats Card

Library and watch stats from **JellyHA**, for a Stats tab:

- **KPI tiles:** titles in the library (with movie / series / episode counts), storage, and who's watching now.
- **"Titles added this month"**, from the recorder's long-term statistics of the library count. It falls back to recent history, which only reaches back about 10 days.
- **Watched rings** for movies, series and episodes. If a percentage sensor is unavailable, the ring is worked out from the watched / unwatched counts instead.
- **Latest movie and episode added**, with posters.

Sensors are **found automatically** by JellyHA's names, with or without an area prefix such as `server_room_`. Override any of them under `entities`, or with flat `<role>_entity` keys, which is what the visual editor writes.

```yaml
type: custom:jellyfin-stats-card
title: Jellyfin
added_this_month: true
entities:                       # all optional
  library: sensor.jellyha_library
  storage: sensor.jellyha_library_movies_storage_size
  active_sessions: sensor.jellyha_active_sessions
  movies_watched_pct: sensor.jellyha_library_movies_watched_percentage
  series_watched_pct: sensor.jellyha_library_series_watched_percentage
  episodes_watched_pct: sensor.jellyha_library_episodes_watched_percentage
  latest_movie: sensor.jellyha_latest_movie
  latest_episode: sensor.jellyha_latest_episode
```

| Option | Default | Description |
|---|---|---|
| `entities.<role>` | auto | `library`, `storage`, `active_sessions`, `movies_watched_pct`, `series_watched_pct`, `episodes_watched_pct`, `watched_movies`, `unwatched_movies`, `watched_episodes`, `unwatched_episodes`, `latest_movie`, `latest_episode` |
| `added_this_month` | `true` | Count of titles added since the 1st |
| `watch_time` | — | Per-person watch-time sensors, `{entity, name}` (see below) |
| `title` | — | Optional heading |

**Watch time per person.** JellyHA doesn't report it: its sensors and services cover the library, sessions and playback control, not viewing history. The card therefore doesn't show watch time on its own and never estimates it. If you expose it some other way, for example a REST sensor that reads the Jellyfin **Playback Reporting** plugin's API, list one sensor per person and the card draws a bar for each. Values can be in hours, minutes or seconds; the card reads the unit.

```yaml
watch_time:
  - {entity: sensor.alex_jellyfin_watch_hours, name: Alex}
  - {entity: sensor.sam_jellyfin_watch_hours, name: Sam}
```

---

## Russtum Status Bar

The view badge bar as **one card**, so it can sit once at the top of each view instead of copying the same badges onto every view. Chips look like Home Assistant's own view badges: pill shape, the same spacing, wrapping and centred. They update live and use the same visibility rules (`state`, `state_not`, `numeric_state`, `screen` media queries, `user`, `and`, `or`).

Tap actions run through Home Assistant's own action handler, so confirmation dialogs, `navigate`, `perform-action`, `toggle` and `more-info` behave exactly as they do on badges.

**When no chip is showing, the card hides itself** and Home Assistant removes its space. If it's the only card in its section, the section goes too, so there's no gap at the top of the view. It stays visible while you edit the dashboard, with a hint explaining why it would be hidden.

### Your chips live in one file

So every view shares one list, and your entity IDs stay out of this repository, the chips go in a file in your Home Assistant config:

`/config/www/russtum-status-bar-chips.js` (served as `/local/russtum-status-bar-chips.js`):

```js
window.RusstumStatusBarChips = {
  nav: [      // shown in mode: full and mode: nav
    { "type": "entity", "entity": "zone.home", "display_type": "minimal",
      "tap_action": { "action": "navigate", "navigation_path": "/lovelace/home" },
      "visibility": [{ "condition": "screen", "media_query": "(max-width: 768px)" }] },
  ],
  alerts: [   // shown in mode: full and mode: alerts
    { "type": "entity", "entity": "sensor.updates_available", "name": "Updates", "icon": "mdi:package-up",
      "color": "blue", "show_name": true, "tap_action": { "action": "navigate", "navigation_path": "/config/updates" },
      "visibility": [{ "condition": "numeric_state", "entity": "sensor.updates_available", "above": 0 },
                     { "condition": "screen", "media_query": "(min-width: 769px)" }] },
  ],
};
```

Each chip has the same shape as a view badge, so existing badge YAML or JSON copies straight in. Fields are `entity`, `name`, `icon`, `color`, `show_name`, `show_state`, `show_icon`, `display_type`, `state_content`, `tap_action`, `hold_action` and `visibility`. After editing the file, refresh the dashboard. A plain list works too; give chips `group: nav` or `group: alert` for `mode` to filter them.

The file is loaded with a plain script tag rather than fetched, so it also works when the dashboard is cast to a Google or Nest display.

### Card options

```yaml
type: custom:russtum-status-bar
mode: full          # full (default) | alerts | nav
```

| Option | Default | Description |
|---|---|---|
| `mode` | `full` | `full`: every chip; `alerts`: alert chips only; `nav`: navigation chips only |
| `chips_file` | `/local/russtum-status-bar-chips.js` | Where the chips come from |
| `chips` | — | Chips right in the card config instead of the file |

Colours take HA's names (`red`, `amber`, `deep-orange`, `accent`…), `state`, or any CSS colour.

### At the top of a sections view

Add a full-width section with just this card as the view's first section, and remove the view's `badges:`:

```yaml
type: sections
max_columns: 4
sections:
  - type: grid
    column_span: 4
    cards:
      - type: custom:russtum-status-bar
        grid_options:
          columns: full
  # …the view's other sections
```

Use `mode: alerts` on views that only had the alert badges.

---

## Backup Card

Every backup job on one card: whether it's **OK, running (spinner), queued, failed or stale**, when it last succeeded (in red after 36 h, or "Never succeeded"), how long it took, and a **Run now** button. Run now needs a second tap within 4 s to confirm. A header pill says "All good" or how many jobs need attention.

- **Home Assistant backups:** from the backup integration (`sensor.backup_manager_state`, last successful / attempted / next automatic backup). It shows *failed* when the last attempt didn't succeed.
- **Backrest jobs:** from the **Backup Monitor** integration, found automatically. Backrest's internal maintenance plan (`*_system_*`, job id `_system_`) is always ignored, because it always looks stale. `last_result` maps as follows: `STATUS_SUCCESS` is OK, `STATUS_INPROGRESS` is running, `STATUS_PENDING` is queued, and anything else is failed. A job's `*_stale` sensor marks it stale, even while it runs. The host's failed-jobs count and health show as notes.
- **Jobs Home Assistant can't see** are shown greyed out as "Not monitored" until you give them an `entity` (on / ok / problem) or a `last_success` timestamp sensor.

```yaml
type: custom:backup-card
title: Backups
stale_hours: 36            # default
jobs:                      # leave out to show Home Assistant + every Backrest job found
  - type: home_assistant
  - type: backrest
    name: Photos (nas)
    job: nas_photos        # → sensor.backrest_nas_photos_last_result, _last_success, _last_duration,
                           #   binary_sensor.backrest_nas_photos_stale, button.backrest_nas_photos_run_now
  - name: Game world (server)
    icon: mdi:minecraft
    # entity: binary_sensor.game_backup_ok        # add later; until then "Not monitored"
    # last_success: sensor.game_backup_last_success
```

Each Backrest entity can be overridden per job: `last_result`, `last_success`, `last_duration`, `stale`, `run_now`, `healthy` and `failed_jobs`. `host` defaults to the first part of `job`.

**Status bar chip.** Add `{ type: backups }` to your russtum-status-bar chips. It shows only while a job is failed or stale, for example "Backups: Photos (nas) stale". It takes the same `jobs` / `stale_hours`, plus `name`, `icon`, `color`, `tap_action` and `visibility`.

---

## Alarm Card

A bedside-style alarm:
- **The wake time, big.** Tap it for −/+ buttons and a time picker.
- **An on/off switch.**
- **When it will next ring**: today, tomorrow or the next workday. It asks the **Workday** integration (`workday.check_date`), so holidays count. It warns when the person isn't home, because the alarm automations only run when they are.
- **Status pills**, e.g. "Sunrise 6:45" at wake −15 min, a Sonos backup alarm with its own time, "Alex home".
- **Small toggles** for the automations behind it.

```yaml
type: custom:alarm-card
title: Alarm
wake_time: input_datetime.alex_wake_time
alarm: input_boolean.alex_alarm
workday: binary_sensor.workday_sensor
person: person.alex
pills:
  - {name: Sunrise, icon: mdi:weather-sunset-up, entity: automation.alex_sunrise_lights, offset_minutes: -15}
  - {name: Sonos backup, icon: mdi:speaker, entity: switch.bedroom_speaker_alarm}   # shows the alarm's own time
automations:
  - {entity: automation.alex_wake_up_alarm, name: Wake-up alarm}
  - {entity: automation.alex_sunrise_lights, name: Sunrise lights}
```

| Option | Description |
|---|---|
| `wake_time` | Time-only `input_datetime` (required) |
| `alarm` | `input_boolean` on/off |
| `workday` | Workday sensor; without it every day counts |
| `person` | Pill, plus the "won't ring while away" warning |
| `pills[]` | `entity`, `name`, `icon`, `offset_minutes` (time = wake + offset). A switch with a `time` attribute, such as a Sonos alarm, shows that time |
| `automations[]` | Small on/off toggles |
| `step_minutes` | −/+ step when editing (default 5) |

---

## House Mode Card

A segmented control for a house-mode `input_select` (Regular / Guest / Party…). Under it is every entity carrying a **label**, with its state, grouped by other labels, so it's obvious what guest or party mode has turned off. The card turns **amber** whenever the mode isn't the normal one. Labels come from Home Assistant's entity registry.

```yaml
type: custom:house-mode-card
entity: input_select.house_mode
normal: Regular Operations                     # default: the first option
label: automation_state                        # list entities with this label
groups: [motion_lighting, dynamic_lighting]    # sub-groups; the rest go under "Other"
```

---

## Appliance Card

Washer, dryer and dishwasher: **Running** and for how long (with live watts), **Done** and how long ago (with a **Clear** button), or **Idle**. It reads the helpers a cycle automation keeps: `input_text.<name>_cycle` ("start time|energy" while running), `input_boolean.<name>_done`, `sensor.<name>_power_minute_average` and, optionally, `binary_sensor.<name>_running`.

```yaml
type: custom:appliance-card
title: Laundry & dishes
layout: list            # or compact: one row of small tiles (kitchen display)
appliances: [washer, dryer, dishwasher]     # or {name, id, icon, cycle, done, power, running}
```

---

## Development

Edit the cards in `src/` and push to `master`. Bump `VERSION` for each release; it's shown in the browser console banner and as `window.RusstumCards.version`. The **Build bundle** GitHub Action rebuilds `russtum-cards.js` from `src/` and commits it for you, so don't edit the bundle by hand. Run `git pull` before your next push to pick up that commit.

To build locally instead (for testing before you push):

```bash
./build.sh
```
