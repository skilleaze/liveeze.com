# LIVEEZE daily house carousel — runbook

One new house design per day: design 01 posted 24 Dec 2026, then designs 02–31 daily from 25 Dec 2026 to 23 Jan 2027 (30 days).
Each day: a 6-slide carousel to the LIVEEZE Instagram and Facebook, plus a Reel of the same house to Instagram with licensed Instagram music.

Files here:
- `plan.json`: designs 02–31 (title, kicker, specs, exterior prompt, angle prompt with `{ref}`, three room prompts).
- `posted.json`: which design numbers are done, with Posteeze post ids. Pick the lowest `no` in plan.json that is not in `posted`.
- `make.py <dir>`: builds `out/slide-1..6.jpg` (1080×1350) from `<dir>/meta.json` + generator PNGs. End card: services, ₹4,900 / AED 240, WhatsApp +91 91878 01229.
- `reel.py <dir>`: builds `out/reel.mp4` (1080×1920, ~20 s, silent; music is added by Instagram at posting).

## Step 0 (always first)
Designs 02–04 were posted 24 Dec; 05–10 are **scheduled** 25–30 Dec in Posteeze (carousel 07:38 UTC, Reel 08:08 UTC, one design per day). `posted.json` has `scheduled_through` (UTC date).
- If today's UTC date is on or before `scheduled_through`: do NOT make or post anything. Only run postsListTool for today and check the day's posts published; if one failed, retry it once with the same media, then message the user. Stop there.
- Also, before posting anything on any day, run postsListTool for today: if a LIVEEZE post whose text contains "Design NN." (a house design from this series) is already scheduled or published today, do not post another. Other posts on the account (for example the daily multilingual Reels) do not count.
- After `scheduled_through`, continue with the steps below for the lowest design not in `posted`. If Dreamina has no credits, stop and tell the user.

## Story rule (user, 24 Dec)
No house Reels on the grid. Each design = carousel (Instagram + Facebook feed, 07:38 UTC) + the same `reel.mp4` posted as a **Story** on Instagram and Facebook (settings post_type=story, 08:08 UTC). User: everything we post also goes to Stories. Do NOT post the Reel as a feed post.
Daily 'Watch till the end' Reels (5/day, to 9 Mar 2027) stay as Reels; each also has an Instagram Story copy scheduled 1 minute after it (379 created 24 Dec). Any new Reel scheduled later also gets a Story copy.
Images for designs 11+: Dreamina unlimited only works in the web canvas (Seedream 5.5, 2K, 3:4, max 4 images per run, 1 run at a time); the user downloads each set to Google Drive and we pick them up from there.

## Steps
1. Clone/pull `skilleaze/liveeze.com` (remote may be named `github` or `origin`). Work dir: `/tmp/lz/cNN`.
2. Images on **Dreamina** (the user's credits), canvas projectId `7c3e9a41-2b6d-4f80-9e15-a8d42c6f1b73` ("LIVEEZE – 30 day home carousels"), model `seedream_5.5`, ratio `3:4`, resolution `2K`, 9 credits each. clientRequestIds `lz-cNN-<name>-v1` (bump v only after a real failure).
   - Submit the exterior (`hero`) and the 3 rooms together (t2i). When the hero succeeds, submit the angle (`ext2`) as i2i with `references: [{type: res, id: <hero resourceId>}]` and `{ref}` in the prompt replaced by `<res>RESOURCE_ID</res>`.
   - Check with get_operation_statuses (waitForResult true). If an item fails with "service unavailable", resubmit it once with v2.
   - Download each PNG from `downloadUrl` (curl) into the work dir as `hero.png`, `ext2.png` and `<room>.png`.
   - Look at every image. Redo one (new v) if it has text/watermarks, warped architecture, people, or does not match the house.
3. Write `meta.json`: `{"no", "kicker", "title", "specs", "images": [["hero","Exterior"],["ext2","Exterior · side view"],[room, label]...]}` and run `python3 tools/carousel/make.py /tmp/lz/cNN` then `python3 tools/carousel/reel.py /tmp/lz/cNN`. Check the slides and a few reel frames.
4. Copy `out/slide-*.jpg` and `out/reel.mp4` to `website/social/cNN/`, commit, push to main, wait ~60 s, confirm `https://www.liveeze.com/social/cNN/slide-1.jpg` returns 200.
5. **Posteeze**: switchBusiness `LIVEEZE`. uploadFromUrlTool for each slide and the reel.
   - Carousel, type `now`, to Instagram `cmxx5wiko000mnh72znv1pl17` (settings post_type=post) and Facebook `cmxx5xeh1000onh726avhg42q` (post_type=post), 6 attachments in order.
   - Reel, type `now`, Instagram only, attachment `{path, thumbnailTimestamp: 1000}`, settings post_type=post and `audio` = a calm instrumental from the Instagram audioSearch tool (triggerTool methodName `audioSearch`, e.g. q "calm piano", "ambient", "lofi chill"; use a different track than the last few days), `audio_volume` 100, `video_volume` 0, and `share_to_feed` = false (user wants Reels in the Reels tab only, not on the main grid; only carousels go on the grid). Checked 24 Dec: Posteeze IGNORES share_to_feed, Reels still land on the main grid. Keep it set anyway, but don't promise grid-free Reels; follow the user's latest decision on Reels.
   - Caption (carousel): line 1 `<caption_line>`; 1–2 sentences describing the house and rooms; "Swipe to see the exterior and every room."; "Want to see your own home like this before you build? We design it in 3D first."; "3D walkthrough video · Exterior and interior 3D design · Elevation · 2D and 3D floor plans · Space planning"; "Starting from ₹4,900 or AED 240."; "WhatsApp +91 91878 01229 · www.liveeze.com"; "LIVE EXQUISITELY."; 12–15 hashtags (#LIVEEZE #3DDesign #KeralaHomes #HomeDesign #ExteriorDesign #InteriorDesign #3DVisualization #VillaDesign #HouseElevation #DreamHome …, add #DubaiVilla for the Dubai design). Calm tone, no exclamation marks.
   - Reel caption: shorter version of the same.
6. A few minutes later, postsListTool for today: confirm states are PUBLISHED (or QUEUE). If ERROR, fix and retry once.
7. Append to `posted.json` (`no`, date, post ids, music), commit and push.
8. Send the user a short message: design name, what was posted where, the music used, and anything that went wrong.

Rules: brand palette and tone from CLAUDE.md. Never change the price or WhatsApp number. Never invent prices for other services. If Dreamina credits run out, stop and tell the user (do not switch to another paid tool).
