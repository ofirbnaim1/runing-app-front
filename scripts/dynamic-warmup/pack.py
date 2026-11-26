import glob, os, sys
from PIL import Image
F = sys.argv[1]
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'dyn', 'v1')
ids = ['head', 'armf', 'armb', 'hip', 'ankle', 'swing', 'swingSide', 'lunge', 'knees', 'butt', 'askip', 'bskip']
for f in os.listdir(D):
    if f.endswith(('.webp', '.png')):
        os.remove(os.path.join(D, f))
# The moment of the cycle the still shows (default a quarter), so that no two stills look the same.
STILL = {'lunge': .14, 'swingSide': .25, 'armf': .4, 'armb': .4, 'knees': .3, 'askip': .2, 'bskip': .4}
sheet = Image.new('RGB', (150 * 6, 183 * len(ids)), (28, 25, 36))
for r, i in enumerate(ids):
    fr = [Image.open(x).convert('RGBA') for x in sorted(glob.glob(f'{F}/{i}-*.png'))]
    fr[0].save(f'{D}/{i}.webp', save_all=True, append_images=fr[1:], duration=int(open(f'{F}/{i}.txt').read()), loop=0, quality=68, method=5)
    fr[int(len(fr) * STILL.get(i, .25))].save(f'{D}/{i}.png')
    for c, x in enumerate(sorted(glob.glob(f'{F}/turn-{i}-*.png'))):
        t = Image.open(x).convert('RGBA').resize((150, 183))
        sheet.paste(t, (150 * c, 183 * r), t)
sheet.save(F + '/sheet.png')
print(sum(os.path.getsize(os.path.join(D, f)) for f in os.listdir(D)) // 1024, 'KB')
