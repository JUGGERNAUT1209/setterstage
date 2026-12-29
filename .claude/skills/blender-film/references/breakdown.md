# Taking a reference apart

Goal: a person who reads it understands *why* the picture works and what has to exist for ours to work the same way. "Warm and cinematic" helps nobody. "One low sun from the right, blue sky as the only fill, so every shadow is blue" can be built.

1. `film.py takeapart DIR files...` measures cuts, shot lengths, movement, palette, the tint of shadows and lights, contrast. It tells a cut from a lamp switching on by comparing outlines, but misses dissolves, and burnt-in captions are counted in the colours. Movement has no unit: compare shots with each other, and read the second-by-second numbers to see when something happens.
2. Open the sheets and look. Numbers do not see a silhouette or a joke.
3. Fill the twelve parts. For each: **what it does → what it is made of → how we build it → what we need from the person → what happens without that.**
4. Say which three parts carry the look. Usually shape, light and timing. Spend the effort there.

| Part | Look for | Made of | Built here with | Often needed from the person |
|---|---|---|---|---|
| Beat | what changes, and who knows first | set-up, turn, reaction | beats in frame numbers | the one-line story, or a yes to yours |
| Character shape | silhouette when blacked out; head to body ratio; what is exaggerated | 2 or 3 pushed proportions | `figure.start(macro, targets, push)` | who this is; one picture if it must be specific |
| Face | which feature does the acting | eye size, brows, lids, mouth shapes | face shapes, brow and eye bones | the feeling at the turn |
| Clothes | what they say about the job; where folds gather | fitted garments, trims, stitching, simulated cloth | `trousers jacket coat skirt belt buttons`, `cloth.garment` | job or period; colours that must stay |
| Hair or fur | clumps, direction, edge against light | thousands of strands | `hair combed_hair bun moustache`, `fur.plant` | nothing |
| Place | how few things say "where" | 1 hero wall or object, 2 or 3 helpers, depth behind | `setkit`, Poly Haven models | where; a photo if it is a real place |
| Surfaces | wear, edges, bumps at the size of a hand | scanned materials + bevels + dirt near the ground | `pbr`, `weather`, `ground` with real bumps | nothing |
| Light | count the sources; key direction; how soft; what fills the shadow | one key, a coloured fill, sometimes a rim | `sun_light`, `lamp_light`, `sky` | time of day |
| Colour | 3 main colours and 1 accent; shadow tint against light tint | palette on materials, then light | hex colours from the measurement | brand colours, if any |
| Lens and framing | wide or long; height; where the eye lands; how much is blurred | one lens and one job per shot | `cam`, `put` | shape: 16:9, 9:16, 1:1 |
| Movement | what moves first; the pause before; what arrives late | key poses, overlap, weight | `perform.py` | how big: small and real, or cartoon |
| Cutting | shot lengths; why each cut happens; what sound leads | cuts on a look, a sound or a movement | `cuts` | length; voice or music |

**When the reference cannot answer a part.** A clip of a machine says nothing about faces; a painting says nothing about movement. Write "the reference does not show this", say what you would do, and ask for a second reference if that part carries the film. Do not invent a reading.

**When it has two looks.** Say so, and ask which one they meant. That is usually the most useful question of all.

Also list **what makes it hard** (crowds, water, talking lips, long hair in wind, animals running, hands holding hands). Those decide the price. See the limits in `questions.md`.

Write what you *see*, and mark guesses as guesses: nobody can tell from a picture which program made it, or how long it took.

## Example, one part done properly
> **Light.** Shadows measure blue-grey `#5B6B82`, lights pale yellow `#F6E3B4`: opposite tints, which is why it feels like evening rather than brown. One sun, low (shadows about three times as long as the objects), from the right. Nothing else is lit; the sky does the fill. **We build** `sun_light(az=20, el=16)` with a warm colour and a bluer, stronger `sky()`. **From you:** nothing. **Risk:** if the sky is too weak the shadows go brown. That happened in the postman film and is its weakest point.
