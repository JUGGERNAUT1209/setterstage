# Where things come from

| What | Source | Licence | Notes |
|---|---|---|---|
| Humans, their clothing layer, face shapes | MPFB, extensions.blender.org/add-ons/mpfb | exported characters CC0 | install with `film.py setup --mpfb ZIP` |
| Surfaces, plants, furniture, lamps, skies | polyhaven.com | CC0 | `film.py find`, `film.py assets` |
| Animals, props with rigs | quaternius.com, poly.pizza | CC0 (check each one) | simple shapes: smooth them, recolour, then `fur.plant` |
| More surfaces | ambientcg.com | CC0 | |
| Paintings for the moodboard | Cleveland Museum of Art, The Met | CC0 / public domain | `film.py art` |
| Ready movements | Quaternius Universal Animation Library | CC0 | good for background people. The lead is acted by hand |
| Ready movements | Mixamo | free to use inside a film, the files may not be passed on | the person has to sign in with their own Adobe account |
| Sounds | freesound.org | differs per file: choose CC0 | |

- `examples/postman` needs a dog that `film.py assets` cannot fetch: the Shiba Inu from the Ultimate Animated Animals pack on quaternius.com (CC0), saved as `downloads/dog/shiba.glb` in the film folder.
- Tell the person the source and the size before downloading, and wait for a yes. `film.py assets DIR` lists sizes without downloading.
- Check the licence on the page itself; this table can be out of date.
- Keep a `credits.md` in the film folder with name, source and licence for everything used. CC0 does not demand it, but people ask.
- Things a person sends (photos, logos, a voice) stay on their computer. Do not upload them anywhere without asking.
