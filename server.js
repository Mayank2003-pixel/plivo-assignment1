require("dotenv").config();
const express = require("express");
const plivo = require("plivo");
const cors = require("cors");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));


// ─── Config ─────────────────────────────────────────────────────────────────
const {
  PLIVO_AUTH_ID,
  PLIVO_AUTH_TOKEN,
  PLIVO_FROM_NUMBER,
  BASE_URL,
  ASSOCIATE_NUMBER,
  OTP_SECRET,
  PORT = 3000,
} = process.env;

const client = new plivo.Client(PLIVO_AUTH_ID, PLIVO_AUTH_TOKEN);

// ─── Publicly hosted audio file for Level 2 Option 1 ────────────────────────
// A freely available MP3 from Plivo samples or any public URL
const AUDIO_MESSAGE_URL =
  "https://s3.amazonaws.com/plivocloud/Trumpet.mp3";

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/call  —  Initiate an outbound call
// ─────────────────────────────────────────────────────────────────────────────
app.post("/api/call", async (req, res) => {
  const { to } = req.body;

  if (!to) {
    return res.status(400).json({ success: false, error: "Phone number is required." });
  }

  // Basic E.164 sanity check
  const cleaned = to.replace(/\s+/g, "");
  if (!/^\+\d{7,15}$/.test(cleaned)) {
    return res
      .status(400)
      .json({ success: false, error: "Use E.164 format, e.g. +14155551234" });
  }

  try {
    const response = await client.calls.create(
      PLIVO_FROM_NUMBER,      // from
      cleaned,                // to
      `${BASE_URL}/ivr/otp`,  // answer_url — Plivo will POST here when call is answered
      {
        answer_method: "POST",
        hangup_url: `${BASE_URL}/ivr/hangup`,
        hangup_method: "POST",
      }
    );

    console.log(`[CALL INITIATED] UUID: ${response.requestUuid} → ${cleaned}`);
    return res.json({ success: true, callUuid: response.requestUuid });
  } catch (err) {
    console.error("[CALL ERROR]", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/otp  —  Step 1: Prompt caller to enter OTP
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/otp", (req, res) => {
  console.log("[WEBHOOK] /ivr/otp");

  const response = new plivo.Response();

  response.addSpeak(
    "Welcome to InspireWorks. To continue, please authenticate.",
    { voice: "WOMAN", language: "en-US" }
  );

  const getDigits = response.addGetDigits({
    action: `${BASE_URL}/ivr/verify-otp`,
    method: "POST",
    numDigits: 4,
    timeout: 10,
    retries: 1,
    redirect: true,
  });

  getDigits.addSpeak(
    "Please enter your 4-digit OTP. This is your date of birth in D D M M format.",
    { voice: "WOMAN", language: "en-US" }
  );

  // Fallback if no input
  response.addSpeak(
    "We did not receive your input. Please try again.",
    { voice: "WOMAN", language: "en-US" }
  );
  response.addRedirect(`${BASE_URL}/ivr/otp`);

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/verify-otp  —  Step 2: Validate OTP; re-prompt on failure
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/verify-otp", (req, res) => {
  const digits = req.body.Digits || "";
  console.log(`[VERIFY OTP] Entered: ${digits} | Expected: ${OTP_SECRET}`);

  const response = new plivo.Response();

  if (digits === OTP_SECRET) {
    // ✅ Correct OTP → go to Level 1 IVR
    response.addSpeak("Authentication successful. Welcome!", {
      voice: "WOMAN",
      language: "en-US",
    });
    response.addRedirect(`${BASE_URL}/ivr/language`);
  } else {
    // ❌ Wrong OTP → re-prompt
    response.addSpeak(
      "Incorrect OTP. Please try again.",
      { voice: "WOMAN", language: "en-US" }
    );
    response.addRedirect(`${BASE_URL}/ivr/otp`);
  }

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/language  —  Level 1: Language selection
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/language", (req, res) => {
  console.log("[WEBHOOK] /ivr/language");

  const response = new plivo.Response();

  const getDigits = response.addGetDigits({
    action: `${BASE_URL}/ivr/language-choice`,
    method: "POST",
    numDigits: 1,
    timeout: 10,
    retries: 2,
    redirect: true,
  });

  getDigits.addSpeak(
    "Please select your preferred language. Press 1 for English. Press 2 for Spanish.",
    { voice: "WOMAN", language: "en-US" }
  );

  // Fallback if no input
  response.addSpeak(
    "We did not receive your selection. Please try again.",
    { voice: "WOMAN", language: "en-US" }
  );
  response.addRedirect(`${BASE_URL}/ivr/language`);

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/language-choice  —  Handle Level 1 digit
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/language-choice", (req, res) => {
  const digit = req.body.Digits || "";
  console.log(`[LANGUAGE CHOICE] Digit: ${digit}`);

  const response = new plivo.Response();

  if (digit === "1") {
    // English menu
    response.addSpeak("You selected English.", { voice: "WOMAN", language: "en-US" });
    response.addRedirect(`${BASE_URL}/ivr/menu?lang=en`);
  } else if (digit === "2") {
    // Spanish menu
    response.addSpeak("Seleccionó Español.", { voice: "WOMAN", language: "es-US" });
    response.addRedirect(`${BASE_URL}/ivr/menu?lang=es`);
  } else {
    // Invalid input
    response.addSpeak(
      "Invalid selection. Please press 1 for English or 2 for Spanish.",
      { voice: "WOMAN", language: "en-US" }
    );
    response.addRedirect(`${BASE_URL}/ivr/language`);
  }

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/menu  —  Level 2: Action menu (play audio or connect to associate)
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/menu", (req, res) => {
  const lang = req.query.lang || req.body.lang || "en";
  console.log(`[WEBHOOK] /ivr/menu  lang=${lang}`);

  const response = new plivo.Response();
  const isSpanish = lang === "es";

  const promptText = isSpanish
    ? "Por favor seleccione una opción. Presione 1 para escuchar un mensaje de audio. Presione 2 para hablar con un representante."
    : "Please select an option. Press 1 to listen to an audio message. Press 2 to connect to a live associate.";

  const voiceLang = isSpanish ? "es-US" : "en-US";

  const getDigits = response.addGetDigits({
    action: `${BASE_URL}/ivr/menu-action?lang=${lang}`,
    method: "POST",
    numDigits: 1,
    timeout: 10,
    retries: 2,
    redirect: true,
  });

  getDigits.addSpeak(promptText, { voice: "WOMAN", language: voiceLang });

  // Fallback
  const fallback = isSpanish
    ? "No recibimos su selección. Por favor intente de nuevo."
    : "We did not receive your selection. Please try again.";
  response.addSpeak(fallback, { voice: "WOMAN", language: voiceLang });
  response.addRedirect(`${BASE_URL}/ivr/menu?lang=${lang}`);

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/menu-action  —  Handle Level 2 digit (play audio OR transfer)
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/menu-action", (req, res) => {
  const digit = req.body.Digits || "";
  const lang = req.query.lang || "en";
  const isSpanish = lang === "es";
  const voiceLang = isSpanish ? "es-US" : "en-US";
  console.log(`[MENU ACTION] Digit: ${digit} lang=${lang}`);

  const response = new plivo.Response();

  if (digit === "1") {
    // Play audio message
    const preMsg = isSpanish
      ? "Reproduciendo un mensaje de audio para usted."
      : "Playing an audio message for you.";
    response.addSpeak(preMsg, { voice: "WOMAN", language: voiceLang });
    response.addPlay(AUDIO_MESSAGE_URL);

    // After audio, return to menu
    const postMsg = isSpanish
      ? "Gracias por escuchar. Volviendo al menú principal."
      : "Thank you for listening. Returning to the main menu.";
    response.addSpeak(postMsg, { voice: "WOMAN", language: voiceLang });
    response.addRedirect(`${BASE_URL}/ivr/menu?lang=${lang}`);

  } else if (digit === "2") {
    // Connect to live associate
    const transferMsg = isSpanish
      ? "Conectando con un representante. Por favor espere."
      : "Connecting you to a live associate. Please hold.";
    response.addSpeak(transferMsg, { voice: "WOMAN", language: voiceLang });

    const dial = response.addDial({
      callerId: PLIVO_FROM_NUMBER,
      timeout: 30,
      action: `${BASE_URL}/ivr/dial-action`,
      method: "POST",
    });
    dial.addNumber(ASSOCIATE_NUMBER);

  } else {
    // Invalid
    const errMsg = isSpanish
      ? "Selección inválida. Por favor presione 1 o 2."
      : "Invalid selection. Please press 1 or 2.";
    response.addSpeak(errMsg, { voice: "WOMAN", language: voiceLang });
    response.addRedirect(`${BASE_URL}/ivr/menu?lang=${lang}`);
  }

  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/dial-action  —  Called after dial completes
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/dial-action", (req, res) => {
  const dialStatus = req.body.DialStatus || "unknown";
  console.log(`[DIAL ACTION] Status: ${dialStatus}`);

  const response = new plivo.Response();

  if (dialStatus !== "completed") {
    response.addSpeak(
      "We were unable to connect you to an associate at this time. Thank you for calling InspireWorks. Goodbye.",
      { voice: "WOMAN", language: "en-US" }
    );
  } else {
    response.addSpeak(
      "Thank you for calling InspireWorks. Goodbye.",
      { voice: "WOMAN", language: "en-US" }
    );
  }

  response.addHangup();
  res.set("Content-Type", "application/xml");
  res.send(response.toXML());
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /ivr/hangup  —  Call hangup event (logging)
// ─────────────────────────────────────────────────────────────────────────────
app.post("/ivr/hangup", (req, res) => {
  console.log("[HANGUP]", req.body);
  res.sendStatus(200);
});

// ─────────────────────────────────────────────────────────────────────────────
// Health check
// ─────────────────────────────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({ status: "ok", baseUrl: BASE_URL });
});

app.listen(PORT, () => {
  console.log(`\n🚀 InspireWorks IVR Server running on port ${PORT}`);
  console.log(`   Base URL: ${BASE_URL}`);
  console.log(`   OTP: ${OTP_SECRET}\n`);
});