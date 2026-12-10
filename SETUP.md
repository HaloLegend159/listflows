# Spruced List — Setup (sprucedlist.online)

## 1. Create the Firebase project
1. Go to https://console.firebase.google.com → **Add project** → name it `listflow` (Analytics can be off).

## 2. Turn on logins
1. **Build → Authentication → Get started**.
2. **Sign-in method** tab → enable **Email/Password** → Save.
3. Enable **Google** too → pick your support email → Save.
4. **Settings** tab → **Authorized domains** → **Add domain** three times:
   - `halolegend159.github.io`
   - `sprucedlist.online`
   - `www.sprucedlist.online`

## 3. Create the database
1. **Build → Firestore Database → Create database**.
2. Pick a location (`nam5 (United States)` is fine) → **Start in production mode**.
3. Open the **Rules** tab → delete what's there → paste all of `firestore.rules` → **Publish**.

## 4. Get the config
1. Gear icon → **Project settings** → **General** → scroll to **Your apps** → click the **</>** (Web) icon.
2. Name it `ListFlow Web` (don't check Hosting) → **Register app**.
3. Copy the values from the `firebaseConfig` it shows into `firebase-config.js`.

## 5. Put it on GitHub Pages
1. Create a new **public** repo named `listflows`.
2. Upload `index.html`, `app.js`, `firebase-config.js`, and `CNAME` (and `firestore.rules` / `SETUP.md` if you want them saved there).
3. Repo **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main` / `(root)` → Save.
4. Same page → **Custom domain** → type `sprucedlist.online` → **Save**.

## 6. Point the domain at GitHub (Namecheap)
1. Namecheap → **Domain List** → **Manage** next to sprucedlist.online → **Advanced DNS**.
2. Delete what's there by default: the **URL Redirect Record** for `@` and the **CNAME** for `www` that points to parkingpage.namecheap.com.
3. Add these records (Host / Value, TTL Automatic):

   | Type | Host | Value |
   |---|---|---|
   | A Record | @ | 185.199.108.153 |
   | A Record | @ | 185.199.109.153 |
   | A Record | @ | 185.199.110.153 |
   | A Record | @ | 185.199.111.153 |
   | CNAME Record | www | halolegend159.github.io. |

4. Wait 10–60 minutes. Back in GitHub → Settings → Pages, the DNS check turns green. Then tick **Enforce HTTPS** (it can take up to an hour before that box can be ticked).
5. The site is at **https://sprucedlist.online** (www and the old github.io address redirect there).

## 7. Bring your Work list over from the desktop app
1. Desktop app → Settings → pick **Work** → **Export list (JSON)**.
2. Website → Settings → **Import JSON file...** → pick that file → **Replace** (or Merge).

## How sharing works
- Everything you create is private to your account.
- Open a list → **Share** → type someone's email → choose **Can edit** or **View only**.
- They sign in to the site with that same email. The list shows up for them under **Shared with Me**.
- Email/password accounts must click the verification link before shared lists appear (this stops someone from signing up with another person's email to see their lists). Google sign-ins are already verified.
- Anyone you share with can use **Leave list**. Only the owner can rename, delete, or change sharing.

## Notes
- Images are compressed and stored in Firestore (free plan works, no Storage/Blaze needed). Each image is capped at about 1 MB after compression.
- Reminders and the morning summary pop up while the site is open in a browser tab (with browser notifications if you allow them). They can't fire while the site is closed.
- Exports don't include images.
