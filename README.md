


<p align="center">
  <img src="docs/banner.svg" alt="ArthSahayak: check it before you pay" width="100%">
</p>

<p align="center">
  <a href="https://arthsahayak.vercel.app/"><img src="docs/live-button.svg" alt="Open the live app: arthsahayak.vercel.app" width="100%"></a>
</p>

<p align="left">
  <a href="https://arthsahayak-api.onrender.com/health"><img alt="API health" src="https://img.shields.io/badge/API-HEALTH%20OK-B8F24B?style=for-the-badge&labelColor=12150F"></a>
</p>
<p align="center"><sub>The API runs on a free server: if it has been idle, the very first check can take a few seconds to wake it (a keep-alive heartbeat pings it every few minutes, and the web app pings it while a tab is open).</sub></p>

## Watch the demo

https://github.com/user-attachments/assets/631b8c9f-b2f0-4555-97ed-eb19208791e8

## 🆕 What's new in the semi-final

<p align="center"><img src="docs/whatsnew.svg" alt="Semi-final highlights: a refund QR scored 94 out of 100, a 60 percent off page that really saves nothing, and 107 rupees safe to spend today" width="100%"></p>

The first round caught scam messages. The semi-final version covers the other ways a student loses money: **catch the scam, pause the impulse, see where the money went.** Three new tools, same live app, no sign-up.

| | What the student does | What they get |
|:--|:--|:--|
| 📷 **UPI QR check**<br>[Check → UPI QR](https://arthsahayak.vercel.app/check?mode=qr) | Scans a QR someone sent "to receive a refund" with the phone camera, or uploads a screenshot of it. | The QR is read **on the phone, nothing is uploaded**. We show who it really pays and how much would leave the account: **"Don't scan this. It would take money from you."** |
| 🛍️ **Screenshot buy check + wishlist**<br>[Buy](https://arthsahayak.vercel.app/buy) | Drops a screenshot of any shopping page (or taps *Try a sample screenshot*). | Gemini vision reads the name, price and MRP. A **fake "60% off" is called out**, the **best time to buy** is shown, and the item can wait in a **48-day wishlist** that says when its price is usually lowest, with a *Saved by waiting* total. |
| 📒 **Money diary**<br>[Diary](https://arthsahayak.vercel.app/diary) | Taps the mic and just talks (the box fills phrase by phrase while they speak), or types, *"chai 20, auto 60, kal recharge 299"* in **English, Hindi or Hinglish** (no language setting), or pastes a bank SMS. | Plain rules read the line **with no AI call**; the student checks the rows and saves. Tell it *"I have ₹1,800 for 12 days"* and it shows **what is safe to spend today** and warns early if the money will run short. |

<table>
<tr>
<td width="50%"><b>UPI QR check</b>: a "refund" QR, caught<br><img src="docs/screens/qr-result.jpg" alt="UPI QR check result: score 94, don't scan this, it would take money from you, with five reasons"></td>
<td width="50%"><b>Screenshot buy check</b>: fake discount and best time<br><img src="docs/screens/buy-screenshot.jpg" alt="Before you buy: a fake discount card, a fair price check, and a wait-for-the-sale call"></td>
</tr>
<tr>
<td width="50%"><b>Wishlist</b>: 48-day wait, when the price is lowest, price update<br><img src="docs/screens/wishlist.jpg" alt="Wishlist with a saved-by-waiting total and a best-time-to-buy call per item"></td>
<td width="50%"><b>Money diary</b>: safe to spend today, pace, categories<br><img src="docs/screens/diary.jpg" alt="Money diary showing safe to spend today, a short-by-3-days warning and spending by category"></td>
</tr>
</table>

**Try each in 30 seconds** (no sign-up, works on a phone)

1. **QR:** open [Check → UPI QR](https://arthsahayak.vercel.app/check?mode=qr), tap *"Scan to get refund" QR*, then tap *Get a refund, prize or payment* to see the verdict harden. On a phone, tap *Scan with camera* and point it at the sample QR images linked on that page.
2. **Buy:** open [Buy](https://arthsahayak.vercel.app/buy), tap *Try a sample screenshot*, read the *Fake discount* card, then *Add to wishlist*. For a one-minute wait to see it turn ready, use [`/buy?fast=1`](https://arthsahayak.vercel.app/buy?fast=1).
3. **Diary:** open [Diary](https://arthsahayak.vercel.app/diary), tap *Load Priya's week*, or tap a sample line.

**How the new checks decide** (and what they can't know)

- **QR rules.** Each red flag has a weight and they combine like the message check (0 to 34 safe, 35 to 69 careful, 70 to 100 scam): an amount already filled in, "refund / prize / KYC" in the note, a name that doesn't match who the sender claimed to be, AutoPay or collect requests, an unusual UPI handle. Telling us *why you have the QR* changes the call: "to receive money" is red on any QR, because **a UPI QR can only take money out of your account**, while a friend's QR with "refund" in the note counts for less. We can't see who really owns a UPI ID, so this is a heuristic, not proof.
- **Wishlist.** Items wait 48 days, long enough to reach the next big sale and for the urge to fade. Each says when its price is usually lowest: the next big sale and its date, the cheapest month of the last six, or, when we have no history, that prices are usually lowest in the big sales. Nothing tracks prices live.
- **Fake discount.** The page's MRP is compared with what the product usually sells for. If the MRP is 1.4 times the usual price or more while the price is close to usual, it is called a fake discount. Usual prices come from a small curated table, or are Gemini's estimate (and say so). They are **not live prices**, and the wishlist does not track prices on its own: *Update price* re-runs the check on a price you type.
- **Diary.** Regex rules read amounts (₹, rs, k, sau, hazaar, Devanagari too), days (*kal*, *parso*) and bank debit or credit SMS, and pick a category. Gemini only sees the pieces the rules couldn't read (and Roman-Hindi amounts like *do sau 99* are understood too). **13 of our 14 example lines are read by rules alone** (a small set, so read it as a design goal, not a benchmark).
- **Voice.** Tap the mic and talk; pause between items. The phone finds your pauses itself and sends each phrase to Gemini as soon as it ends, so the box fills item by item **while you are still talking** (about 2 to 4 seconds behind each pause, which is Gemini's own speed). In desktop Chrome, Edge and Safari a rough **"Hearing:" line also appears instantly**, word by word, from the browser's own recognizer, and Gemini's accurate text replaces it. Gemini hears English, Hindi or Hinglish on its own (no language setting), writes amounts as digits, and the diary rules read the result. You see and can edit the rows before anything is saved. While recording, a live level bar shows the microphone hears you, and a silent clip is never sent (a model asked to transcribe silence invents a line).
- **Privacy.** The diary, the wishlist and the QR check keep their data in your browser only. What goes to Google Gemini: screenshots, voice clips (not stored by us), typed product names and prices (Buy), and diary text the rules can't read.

**Also in this version**

- 🛟 **The free server no longer feels asleep.** A self-restarting GitHub heartbeat and a ping while a tab is open keep it awake, and the loading card says so if it is waking up.
- 🛡️ **A Gemini outage no longer slows the app.** A circuit breaker skips Gemini after repeated 503s and answers offline at once (the screenshot reader says "type it instead" immediately).
- 🧪 **310 automated tests** (195 backend, 115 frontend) run in CI, plus a live contract test that checks the real API against the app's schemas.
- 📚 Docs, the *How it works* page and this README were brought up to date.

## ⚡ The Pitch

**Students lose money three ways: fake "part-time jobs", impulse buys, and not knowing where it went.**
ArthSahayak checks the offer **before the money leaves your UPI**, shows the **exact words** that look wrong, in **English or Hinglish**, and points to something safer.

- 🟥 **Scam checker**: paste a DM, upload a screenshot or scan a UPI QR → a score 0–100 and every red flag, explained.
- 🟨 **Before you buy**: drop a product screenshot, see if the "70% off" is real, the best time to buy, cheaper picks, and the price in *canteen lunches*; park it in a wishlist if you're not sure.
- 🟦 **Money diary**: say what you spent in Hinglish and see what's safe to spend today.
- 🟩 **Not a chatbot wrapper**: a trained classifier + explainable rules + link forensics, fused into one honest score; AI only where it helps, and never required for the core check.

<p align="center"><img src="docs/stats.svg" alt="Key numbers" width="100%"></p>

## 🎯 Why it exists

Indian students lost part of **₹22,495 crore** to cyber fraud in 2025 *(ThePrint, Jan 2026)*, and **4.3 crore** of them study in higher education *(AISHE 2021-22)*. Fake "part-time jobs" are a daily DM. Today's defences arrive too late:

| | Caller-ID apps | Bank SMS alerts | Searching online | **ArthSahayak** |
|:--|:--:|:--:|:--:|:--:|
| Checks **before** you pay | partly | ❌ | ❌ | ✅ |
| Shows the **exact red flag** | ❌ | ❌ | ❌ | ✅ |
| Works on a **screenshot** | ❌ | ❌ | ❌ | ✅ |
| Checks a **UPI QR** before you scan | ❌ | ❌ | ❌ | ✅ |
| Suggests a **safe option** | ❌ | ❌ | ❌ | ✅ |

## 🎬 Meet Priya

<p align="center"><img src="docs/flow.svg" alt="Priya's story: scam caught, safer gig, ₹2,601 saved" width="100%"></p>

### Try it in 4 taps (no sign-up, works on a phone)

**1.** Open the [live app](https://arthsahayak.vercel.app) → **2.** tap **Check** → **3.** hit *Use Priya's scam message* → **4.** read the verdict, then tap the play button for *Before you buy*.

## 👀 See it

<table>
<tr>
<td width="50%"><b>Landing</b>: living 3D moss; the play button opens <i>Before you buy</i><br><img src="docs/screens/landing.jpg" alt="Landing page"></td>
<td width="50%"><b>Result</b>: verdict stamp, ten-block gauge, highlighted phrases<br><img src="docs/screens/check-result.jpg" alt="Scam check result"></td>
</tr>
<tr>
<td width="50%"><b>Before you buy</b>: Priya saves ₹2,601<br><img src="docs/screens/buy.jpg" alt="Before you buy"></td>
<td width="50%"><b>How it works</b>: three checks, one honest score<br><img src="docs/screens/how.jpg" alt="How it works"></td>
</tr>
</table>

## 🧠 How it works

<p align="center"><img src="docs/architecture.svg" alt="Architecture: phone to Next.js to FastAPI with classifier, rules, domain age and Gemini vision, fused into one score" width="100%"></p>

The scam score is the classifier, the rules and the link check, fused. Gemini is used only for the extras around it: reading screenshots (messages and product pages), the Before-you-buy product expert, and the few diary lines the rules can't read. Each of those has an offline fallback, so the app still answers when Gemini is slow or down. The QR check, the wishlist and the diary maths run in the browser.

## 🧪 We test it, and we show the misses

<p align="center"><img src="docs/eval.svg" alt="Scams caught and false alarms on dev, test and hard sets" width="100%"></p>

**Six messages the classifier had never seen** (none in the training data):

| Message | Verdict | Scam probability |
|:--|:--:|--:|
| "Shortlisted for Amazon WFH internship… pay ₹1,499 fee… send UPI ID and OTP" | 🟥 SCAM | **98.3%** |
| "Selected for WFH internship. Pay Rs. 999 fee… Rs. 5,000 daily" | 🟥 SCAM | **99.5%** |
| "Last few slots! Mega counseling session… fill the form, referral code" | 🟥 SCAM | **88.7%** |
| "Refund of Rs. 799 for order credited" | 🟩 LEGIT | 24.2% |
| "Monthly subscription renewed. Next billing 12 Jan" | 🟩 LEGIT | 2.6% |
| "Order confirmed, delivery 15 December" | 🟩 LEGIT | 0.7% |

> Closest call: a genuine refund SMS at 24%. Every number is reproducible: [`arthsahayak_backend/scripts/calibrate_fusion.py`](arthsahayak_backend/scripts/calibrate_fusion.py).

The semi-final tools are tested too: **195 backend tests** (the API: screenshot reader, fake-discount maths, the diary parser including Hindi lines, the Gemini circuit breaker) and **115 frontend tests** (QR rules, diary and wishlist maths, the API contract), all run in CI.

## 🧱 Built with

<p align="center"><img src="docs/stack.svg" alt="Tech stack" width="100%"></p>

## 🏆 Where to look, judges

| You care about | Look here |
|:--|:--|
| **Does it work?** | [Live app](https://arthsahayak.vercel.app) · [Priya's demo, one click](https://arthsahayak.vercel.app/check?demo=priya) · [QR check](https://arthsahayak.vercel.app/check?mode=qr) · [Diary](https://arthsahayak.vercel.app/diary) · [API health](https://arthsahayak-api.onrender.com/health) |
| **What changed since round 1** | [What's new](#-whats-new-in-the-semi-final) · [`docs/DETAILS.md`](docs/DETAILS.md) |
| **Real problem, real users** | Priya's story above · fake internships, "scan to receive" QRs and fake "70% off" pages hit students daily |
| **Technical depth** | Architecture + evaluation above · [`arthsahayak_backend/`](arthsahayak_backend) · [full notes](docs/DETAILS.md) |
| **Honesty** | Misses and false alarms are shown, data is labelled *synthetic*, test split was run **once**, prices are *ranges not live*, QR check is *a heuristic* |
| **Engineering** | 310 automated tests, CI on every push, sized for a free 512 MB server (measured 265 MB on 13 Dec), Gemini circuit breaker, commits via OxCode |

## 🚀 Run it

```bash
# API (Python 3.12)
cd arthsahayak_backend && pip install -r requirements.txt && python scripts/fetch_models.py
cp .env.example .env            # add GEMINI_API_KEY only for screenshots, Buy picks and diary leftovers
uvicorn app.main:app --port 8000

# Web (new terminal)
cd frontend && cp .env.example .env.local && npm install && npm run dev   # http://localhost:3000

# Tests
cd arthsahayak_backend && pip install -r requirements-test.txt && python -m pytest -q
cd frontend && npm test                                  # add LIVE_API=http://localhost:8000 to also test the real API
```

## 🔒 Privacy and business model

No accounts, no database. Your message is scored and forgotten, and the share card sends only the score, never the text. The **diary, the wishlist and the "money kept" tally live only in your browser**, and the **QR check never leaves your phone**. What does leave: screenshots (read by Google Gemini), the product name and price you type in Before you buy, and diary pieces the rules can't read. Free for students; a paid dashboard for college placement cells is the plan (not revenue yet).

## 🔍 Honest limits

The dataset is **synthetic and templated** (we split by message family and keep a hand-written hard set). Rules can miss brand-new wording. English and Hinglish only. A low score is a signal, never a guarantee.
Semi-final tools: **prices are curated or estimated ranges, not live**, and the wishlist doesn't track prices by itself. The QR check can't see who owns a UPI ID and a merchant code can be faked. Voice typing needs a microphone and Gemini to be reachable; the text appears a few seconds after each pause (the instant "Hearing:" line exists only in desktop Chrome, Edge and Safari and is rough). Data kept in the browser is lost if you clear it (the diary can be exported as CSV). Gemini's free tier has bad minutes: the app falls back, but screenshot reading can say "type it instead".
Next: a WhatsApp forward-and-check bot, more real hard cases, Hindi and Tamil for the message check.

## 👥 Team Merge Conflict Squad

**Souvik Koley** (lead) · **Sahil Vishwasrao** (AI engine) · **Sarthak Dey** (data and evaluation) · **Ankit Anand** (design and integration)

Built for **Rack It Up 2026**, Theme 02 *Student Life & Learning*. Most commits were made through the [OxCode](https://www.oxcode.ai/) agent (see the co-author trailer in the history).
Landing hero based on *Sylva: Living Green* from [ThreeUI](https://threeui.com) (MIT); Lexend (OFL) and three.js (MIT); QR reading by [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0). Licences in `frontend/public/landing/licenses/`.
