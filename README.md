<p align="center">
  <img src="docs/banner.svg" alt="ArthSahayak: check it before you pay" width="100%">
</p>

<p align="center">
  <a href="https://arthsahayak.vercel.app/check?demo=priya"><img src="docs/live-button.svg" alt="Open the live app: arthsahayak.vercel.app" width="100%"></a>
</p>

<p align="center">
  <a href="https://arthsahayak.vercel.app"><img alt="Home" src="https://img.shields.io/badge/HOME-arthsahayak.vercel.app-FFD93D?style=for-the-badge&labelColor=12150F"></a>
  <a href="https://arthsahayak.vercel.app/check?demo=priya"><img alt="Try the demo" src="https://img.shields.io/badge/TRY%20PRIYA'S%20SCAM-1%20CLICK-FF5A49?style=for-the-badge&labelColor=12150F"></a>
  <a href="https://arthsahayak-api.onrender.com/health"><img alt="API health" src="https://img.shields.io/badge/API-HEALTH%20OK-B8F24B?style=for-the-badge&labelColor=12150F"></a>
</p>
<p align="center"><sub>The API runs on a free server: if it has been idle, the very first check can take a few seconds to wake it (a keep-alive ping runs every 10 minutes).</sub></p>
<!-- DEMO VIDEO: add a badge here at submission, e.g. [![Demo video](https://img.shields.io/badge/%E2%96%B6%20DEMO%20VIDEO-3%20MIN-9BD8FF?style=for-the-badge&labelColor=12150F)](VIDEO_URL) -->

## ⚡ The Pitch

**Students lose money twice: to fake "part-time jobs", and to impulse buys.**
ArthSahayak checks the offer **before the money leaves your UPI**, shows the **exact words** that look wrong, in **English or Hinglish**, and points to something safer.

- 🟥 **Scam checker**: paste a DM or upload a screenshot → score 0–100 + every red flag, highlighted.
- 🟨 **Before you buy**: cheaper picks, student perks, and the price in *canteen lunches*.
- 🟩 **Not a chatbot wrapper**: a trained classifier + explainable rules + link forensics, fused into one honest score.

<p align="center"><img src="docs/stats.svg" alt="Key numbers" width="100%"></p>

## 🎯 Why it exists

Indian students lost part of **₹22,495 crore** to cyber fraud in 2025 *(ThePrint, Jan 2026)*, and **4.3 crore** of them study in higher education *(AISHE 2021-22)*. Fake "part-time jobs" are a daily DM. Today's defences arrive too late:

| | Caller-ID apps | Bank SMS alerts | Searching online | **ArthSahayak** |
|:--|:--:|:--:|:--:|:--:|
| Checks **before** you pay | partly | ❌ | ❌ | ✅ |
| Shows the **exact red flag** | ❌ | ❌ | ❌ | ✅ |
| Works on a **screenshot** | ❌ | ❌ | ❌ | ✅ |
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

## 🧱 Built with

<p align="center"><img src="docs/stack.svg" alt="Tech stack" width="100%"></p>

## 🏆 Where to look, judges

| You care about | Look here |
|:--|:--|
| **Does it work?** | [Live app](https://arthsahayak.vercel.app) · [Priya's demo, one click](https://arthsahayak.vercel.app/check?demo=priya) · [API health](https://arthsahayak-api.onrender.com/health) |
| **Real problem, real users** | Priya's story above · fake internships and task scams hit students daily |
| **Technical depth** | Architecture + evaluation above · [`arthsahayak_backend/`](arthsahayak_backend) · [full notes](docs/DETAILS.md) |
| **Honesty** | Misses and false alarms are shown, data is labelled *synthetic*, test split was run **once** |
| **Engineering** | 54 tests, CI on every push, runs in **265 MB** on a free server, commits via OxCode |

## 🚀 Run it

```bash
# API (Python 3.12)
cd arthsahayak_backend && pip install -r requirements.txt && python scripts/fetch_models.py
cp .env.example .env            # add GEMINI_API_KEY only if you want screenshot checks
uvicorn app.main:app --port 8000

# Web (new terminal)
cd frontend && cp .env.example .env.local && npm install && npm run dev   # http://localhost:3000
```

## 🔒 Privacy and business model

No accounts, no database: your message is scored and forgotten, and the share card sends only the score, never the text. Screenshots are read by Google Gemini. Free for students; a paid dashboard for college placement cells is the plan (not revenue yet).

## 🔍 Honest limits

The dataset is **synthetic and templated** (we split by message family and keep a hand-written hard set). Rules can miss brand-new wording. English and Hinglish only. A low score is a signal, never a guarantee. Next: a WhatsApp forward-and-check bot, more real hard cases, Hindi and Tamil.

## 👥 Team Merge Conflict Squad

**Souvik Koley** (lead) · **Sahil Vishwasrao** (AI engine) · **Sarthak Dey** (data and evaluation) · **Ankit Anand** (design and integration)

Built for **Rack It Up 2026**, Theme 02 *Student Life & Learning*. Most commits were made through the [OxCode](https://www.oxcode.ai/) agent (see the co-author trailer in the history).
Landing hero based on *Sylva: Living Green* from [ThreeUI](https://threeui.com) (MIT); Lexend (OFL) and three.js (MIT). Licences in `frontend/public/landing/licenses/`.
