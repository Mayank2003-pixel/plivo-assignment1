# InspireWorks IVR Demo — Plivo Voice API

A demo IVR system built for the Plivo FDE Technical Assignment. Demonstrates outbound calling, OTP caller authentication, and a multi-level IVR menu using Plivo's Voice API.



## Features

- **Outbound Call** triggered from a web UI
- **OTP Authentication** — caller enters birthdate in DDMM format; loops on failure
- **Level 1 IVR** — Language selection (English / Spanish)
- **Level 2 IVR** — Play audio message OR connect to live associate

---

## Prerequisites

- Node.js v16+
- A [Plivo account](https://console.plivo.com) with:
  - Auth ID and Auth Token
  - A purchased/verified phone number
- [ngrok](https://ngrok.com/download) to expose your local server

---

## Setup

### 1. Clone and install


git clone <your-repo-url>
cd plivo-ivr
npm install


### 2. Configure environment

Copy `.env` and fill in your values:


cp .env .env.local


Edit `.env`:


PLIVO_AUTH_ID=your_auth_id
PLIVO_AUTH_TOKEN=your_auth_token
PLIVO_FROM_NUMBER=+1XXXXXXXXXX     # Your Plivo number
BASE_URL=https://xxxx.ngrok-free.app
ASSOCIATE_NUMBER=+1XXXXXXXXXX      # Placeholder forwarding number
OTP_SECRET=1503                    # Your birthdate in DDMM format
PORT=3000


### 3. Start ngrok


ngrok http 3000

Copy the HTTPS URL (e.g. `https://abc123.ngrok-free.app`) and set it as `BASE_URL` in `.env`.

### 4. Start the server

bash
npm start
# or for development with auto-reload:
npm run dev


### 5. Open the UI

Navigate to `http://localhost:3000` in your browser.



## Testing

1. Enter the destination phone number in E.164 format (e.g. `+14155551234`)
2. Click **Initiate Outbound Call**
3. Answer the call on your phone
4. Enter the **wrong OTP** first (e.g. `0000`) — you'll be re-prompted
5. Enter the **correct OTP** (your DDMM birthdate, e.g. `1503`)
6. Press `1` for English or `2` for Spanish
7. Press `1` to hear the audio or `2` to be connected to the associate

---

## Plivo Credentials

| Variable | Where to find |
|---|---|
| `PLIVO_AUTH_ID` | [console.plivo.com](https://console.plivo.com) → Dashboard |
| `PLIVO_AUTH_TOKEN` | Same as above |
| `PLIVO_FROM_NUMBER` | Phone Numbers → Your Numbers |

---

## Webhook Routes

| Route | Purpose |
|---|---|
| `POST /api/call` | Initiate outbound call |
| `POST /ivr/otp` | Prompt for OTP |
| `POST /ivr/verify-otp` | Validate OTP, redirect on pass/fail |
| `POST /ivr/language` | Level 1 — language selection prompt |
| `POST /ivr/language-choice` | Handle language digit |
| `POST /ivr/menu` | Level 2 — action menu |
| `POST /ivr/menu-action` | Handle action digit (audio/transfer) |
| `POST /ivr/dial-action` | Callback after dial attempt |
| `POST /ivr/hangup` | Hangup event logging |

---

## Notes

- OTP is hardcoded as your birthdate in DDMM format in the `.env` file (`OTP_SECRET`).
- The audio file URL is a publicly hosted MP3 (`AUDIO_MESSAGE_URL` in `server.js`) — replace with your own if needed.
- The associate number can be your own mobile for testing.
- ngrok URL changes every restart — update `BASE_URL` in `.env` each time.