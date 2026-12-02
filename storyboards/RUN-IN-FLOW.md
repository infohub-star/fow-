# Make the "Think with Claude" storyboard in Google Flow

Paste everything below the line into Claude Code (or the Code tab of the Claude app) **on your computer**, in a
chat where the flow-mcp tools are connected. Every picture is made by Google Flow through flow-mcp. Stills cost
0 credits; nothing here makes video.

---

Use only the flow-mcp tools (flow_*) to make these pictures. Do not draw anything yourself. Stills only: no
video, nothing that spends credits.

1. Run `flow_status`. If I am not signed in or no project is open, stop and tell me.
2. `flow_new_project` with the title "Think with Claude – Sticker Pop".
3. Ask me for a photo of myself (chest-up, facing the camera) and wait for its path. Then `flow_character`:
   name "Trainer", image = my photo, look = a short description of what the photo shows.
4. Download these free-licence source photos into ~/flow-mcp-out/ThinkWithClaude/sources/ (open each page and take
   the full-size image; skip any page that is Unsplash+ or not free to use, and tell me):
   - hook.jpg: https://www.pexels.com/photo/confused-man-looking-at-the-laptop-screen-6517090/
   - problem.jpg: https://unsplash.com/photos/man-holding-head-in-frustration-at-desk-with-laptop-bu5LEzvtAKY
   - use1.jpg: https://www.pexels.com/photo/a-person-holding-documents-7545311/
   - use2.jpg: https://unsplash.com/photos/smiling-woman-writing-at-a-desk-with-a-pen-Bsro36bCSIg
   - use3.jpg: https://www.pexels.com/photo/smiling-woman-sitting-in-an-office-and-waving-to-a-laptop-screen-12912121/
5. One `flow_generate` call, project "ThinkWithClaude", 11 image scenes, every one with type "image",
   aspect_ratio "9:16", max_credits 0, in this order (the technique id adds the Sticker Pop look):

| # | prompt | technique | reference_images |
|---|---|---|---|
| 0 | The man from the reference, cut out as a white-edged sticker on the left, pointing to the right, big smile; lots of empty space top and right. | img-photo-to-sticker-pop | asset:Trainer |
| 1 | The confused man from the photo at his laptop, cut out as a white-edged sticker, lower left; top third empty. | img-photo-to-sticker-pop | sources/hook.jpg |
| 2 | The frustrated man from the photo, head in hands, cut out as a white-edged sticker, bottom centre; middle of the frame empty. | img-photo-to-sticker-pop | sources/problem.jpg |
| 3 | Background only: yellow waves sweeping in from the left, sparkle stars, big empty centre. No people. | img-sticker-pop | |
| 4 | Background only: yellow waves from the right, sparkle stars, lots of empty space. No people. | img-sticker-pop | |
| 5 | The hands and papers from the photo, cut out as a white-edged sticker, lower left; upper area empty. | img-photo-to-sticker-pop | sources/use1.jpg |
| 6 | The woman writing from the photo, cut out as a white-edged sticker, bottom right corner; upper two-thirds empty. | img-photo-to-sticker-pop | sources/use2.jpg |
| 7 | The smiling woman at her laptop from the photo, cut out as a white-edged sticker, bottom left; middle empty. | img-photo-to-sticker-pop | sources/use3.jpg |
| 8 | Background only: yellow waves from the right, extra sparkle stars, big empty centre. No people. | img-sticker-pop | |
| 9 | Background only: yellow waves from the left, sparkle stars, mostly empty. No people. | img-sticker-pop | |
| 10 | The man from the reference waving and smiling, cut out as a white-edged sticker, bottom centre; upper half empty. | img-photo-to-sticker-pop | asset:Trainer |

   (Use the absolute path for every sources/ file.)
6. `flow_wait` until every image has finished, then list the 11 files and show them to me as one contact sheet.
   If one came out with text or letters drawn in it, or the wrong person, make just that one again.

For the calmer "Simple Days" look instead, use img-photo-to-simple-days and img-simple-days in place of the two
sticker-pop ids.
