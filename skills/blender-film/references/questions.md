# What to ask, and the sheet that shows it

The sheet (`film.py sheet DIR`) exists so the person can see what this quality rests on *before* time is spent. Keep every line short and in plain words: "the lens" is fine, "f-stop" is not.

## What this quality needs
These are the things that decided the postman film. Fewer of them means a plainer result, not a cheaper version of the same one.

| Needed | Who | If it is missing |
|---|---|---|
| One clear beat: something changes and somebody reacts | person, or you propose three | a nice picture that moves, and nothing to remember |
| A look: 1 to 5 references, or a yes to your moodboard | person | you guess the taste, and lose a round |
| Who the character is, in one sentence, with one thing that is odd about them | person | a default mannequin |
| A yes at the still and at the rough | person | faults are found after hours of rendering |
| A computer with a graphics card (8 GB is enough) | person | final frames take minutes each |
| Sound: voice, music, effects | person, or silent | it plays silent; acting has to carry it alone |
| This character, place and acting, made by hand | you | this is the work, a few rounds of it |

## Questions, most important first
In chat, ask two to four: the ones whose answer you cannot see in the request and that change the film most. The sheet can hold up to eight, because there each one already has your pick and needs no typing. Leave out any that the request answers.

1. **What happens?** Offer three beats if they have only a theme. *Costs:* each extra beat is about 2 to 4 seconds, a camera, and a round of acting.
2. **How close to the reference?** Same feeling (light, colour, rhythm) / same feeling and same kind of character / only as inspiration.
3. **Who is it?** Age, build, job, and the odd thing. *Costs:* a second acting person nearly doubles character and acting work. An animal with fur adds a round.
4. **Where and when?** Time of day matters more than the place. *Costs:* one wall and a street is one round; a room seen from all sides is two or three.
5. **How long, and what shape?** 5 s, 10 s, 20 s; 16:9, 9:16, 1:1. *Costs:* rendering grows with length. Measured once, on a sunlit street with an RTX 2070: about 1 hour per 10 seconds at 1080p. Dark scenes can take longer. Theirs gets measured with `estimate`.
6. **How big is the acting?** Small and real / storybook / cartoon.
7. **Sound?** Silent / they supply it / you find free effects. A voice must exist *before* the timing is set.
8. **What must not change?** Logo, colours, a real person's likeness (needs that person's permission), a real place.
9. **What is it for?** A post, a pitch, a test. Decides how far to go.

Good defaults: 8 to 10 seconds, 16:9, one person, one place, one surprise, evening light, storybook acting, silent.

When the film is meant for phones, or the request says "short" or "reel" and nothing else, ask about the shape early: it changes every frame.
If they name a studio, say it once and lightly: "an original character in that warm storybook style, not their characters".

## What the kit has done, and what is new ground
Done: one person walking, stopping, turning, noticing, sighing, leaping, touching a post; jackets, long coats, trousers, hats, bags, scarves; strand hair and short fur; a street by day and by night; lamps that switch; a small animal reacting.
New ground, so list it under `untested` and expect an extra round: things held in the hand and moved, string or rope pulled tight, a person hanging or lifted, a prop that acts, interiors, wide landscapes, rain, fog.

## Three levels to offer
| Level | What they get | What it takes |
|---|---|---|
| Sketch | the rough: real acting and framing, simple light, half size | the breakdown, a look, 1 or 2 rounds; minutes to render |
| **Film** | what the postman film is: cloth, detailed set, full light, motion blur | everything in the table above, a few rounds; about 1 h of rendering per 10 s |
| Film with sound and extra polish | the same with sound, more close shots, more dressing | the same plus a sound file or time to find sounds, more rounds |

## Say no early to
Lip-synced speech, crowds, running animals, water or fire as the star, long loose hair in wind, two people touching, a real person's face, exact copies of a studio's character. Offer the nearest thing that works: speech → a look and a caption; crowd → two people and shadows; running dog → its shadow, then the dog standing.

## plan/brief.json
```json
{
 "title": "The lamp",
 "one_line": "A street lamp goes out over an old woman. She gives it one tap, and it behaves.",
 "references": [{"image": "ref/street.png", "note": "Your picture: one lamp, everything else blue"}],
 "parts": [
  {"part": "Light", "reference": "One warm lamp. All the rest is blue dusk.", "build": "One lamp, a blue sky as fill, wet stones to catch it.", "from_you": ""},
  {"part": "Character", "reference": "Small and round against a tall thin post.", "build": "A free human, pushed: big head, short legs, red coat.", "from_you": "Who is she?", "without": "I make her a retired teacher."}
 ],
 "questions": [
  {"ask": "How big should the acting be?", "why": "This sets the timing of everything.", "options": [
   {"label": "Storybook", "quality": "Clear from far away, still human.", "cost": "A normal amount of work.", "pick": true},
   {"label": "Small and real", "quality": "Subtle. Needs closer shots.", "cost": "One more round on the face."}]},
  {"ask": "Is there anything that must appear?", "why": "", "example": "a colour, an object, a line of text"}
 ],
 "numbers": [["8 s", "192 frames, 3 shots"], ["about 50 min", "final render, to be measured on your card"], ["2 to 4 rounds", "of fixes to the character, place and acting"]],
 "stops": ["The moodboard", "One finished still", "The rough film"],
 "untested": ["Fog under the lamp"],
 "downloads": ["A street lamp and two stone surfaces from Poly Haven, about 40 MB"],
 "limits": ["No spoken lines with matching lips."]
}
```
Fill `parts` with all twelve from `breakdown.md`. Each question with options needs exactly one `pick`. Image paths are relative to `plan/`; `takeapart` saves one picture per shot in `plan/ref/`, which suits the sheet better than the contact sheet. Leave out `untested` and `downloads` when there is nothing to say. Sizes for `downloads` come from `film.py look DIR id id`. With no reference, leave `references` empty and write what you are after in each part's `reference`. The page always adds a box for the person's own words. Never invent a time: either it was measured on their computer, or say "to be measured".
