# Draws the link-preview images (1200x630) for articles and the quiz, in the site's own fonts.
# Run from the repo root after adding an article:  python3 scripts/og-images.py   (needs Pillow)
# Each page then points og:image and twitter:image at its own og.jpg (see README, "Preview images").
# The portrait panel on the right is copied from og-image.jpg, so every card matches the site card.
from PIL import Image, ImageDraw, ImageFont

CARDS = [
    # (output file, label, title, bold part of the last line, rest of the last line)
    ('articles/what-i-look-for-in-qa-and-java-candidates/og.jpg', 'Article · Interviews · Hiring',
     'What I Look for in QA and Java Candidates Now That the Market Got Picky', 'George Datcu', ' · 12 Dec 2026 · 5 min read'),
    ('articles/istqb-ctfl-30-day-plan/og.jpg', 'Article · ISTQB · Certification',
     'How to Pass the ISTQB CTFL v4.0 Exam the First Time: a 30-Day Study Plan', 'George Datcu', ' · 5 Dec 2026 · 4 min read'),
    ('ro/articles/ce-caut-la-candidatii-qa-si-java/og.jpg', 'Articol · Interviuri · Recrutare',
     'Ce caut la candidații QA și Java acum, când piața a devenit pretențioasă', 'George Datcu', ' · 12 dec. 2026 · 5 min'),
    ('ro/articles/plan-istqb-ctfl-30-zile/og.jpg', 'Articol · ISTQB · Certificare',
     'Cum treci examenul ISTQB CTFL v4.0 din prima: plan de studiu pe 30 de zile', 'George Datcu', ' · 5 dec. 2026 · 4 min'),
    ('quiz/og.jpg', 'Quiz · Playwright', 'Spot the flaky test', '6 questions', ' · answers explained'),
    ('ro/quiz/og.jpg', 'Quiz · Playwright', 'Găsește testul instabil', '6 întrebări', ' · cu răspunsurile explicate'),
]

INK, MUTED, BLUE = (17, 17, 17), (92, 92, 92), (0, 102, 255)
FILES = {'400': 'archivo-latin-400', '700': 'archivo-latin-700', 'mono': 'jetbrains-mono-latin-400'}


def font(weight, size):
    """The site's fonts are split in two files: basic Latin, and Latin Extended (ă, ș, ț ...)."""
    name = FILES[weight]
    return (ImageFont.truetype(f'fonts/{name}.woff2', size),
            ImageFont.truetype(f'fonts/{name.replace("latin", "latin-ext")}.woff2', size))


def runs(text):
    out = []
    for ch in text:
        ext = 0x100 <= ord(ch) <= 0x24F and ord(ch) not in (0x131, 0x152, 0x153)
        if out and out[-1][1] == ext:
            out[-1][0] += ch
        else:
            out.append([ch, ext])
    return out


def width(text, f):
    return sum(f[ext].getlength(s) for s, ext in runs(text))


def draw(d, x, y, text, f, fill):
    for s, ext in runs(text):
        d.text((x, y), s, font=f[ext], fill=fill)
        x += f[ext].getlength(s)
    return x


def wrap(text, f, max_width):
    lines, cur = [], ''
    for word in text.split(' '):
        test = (cur + ' ' + word).strip()
        if width(test, f) <= max_width:
            cur = test
        else:
            lines.append(cur)
            cur = word
    return lines + [cur]


panel = Image.open('og-image.jpg').convert('RGB').crop((770, 0, 1200, 630))
for out, label, title, bold, rest in CARDS:
    im = Image.new('RGB', (1200, 630), 'white')
    im.paste(panel, (770, 0))
    d = ImageDraw.Draw(im)
    draw(d, 64, 62, label, font('mono', 22), BLUE)
    # Largest headline size that fits in four lines above the meta line
    for size in range(80 if 'quiz' in out else 64, 38, -2):
        f = font('700', size)
        lines, step = wrap(title, f, 650), int(size * 1.1)
        if len(lines) <= 4 and 120 + step * len(lines) <= 410:
            break
    y = 118
    for line in lines:
        draw(d, 64, y, line, f, INK)
        y += step
    x = draw(d, 64, y + 22, bold, font('700', 26), INK)
    draw(d, x, y + 22, rest, font('400', 26), MUTED)
    d.rectangle((64, 526, 714, 527), fill=INK)
    draw(d, 64, 548, 'georgedatcu.com', font('mono', 22), BLUE)
    im.save(out, 'JPEG', quality=86, optimize=True, progressive=True)
    print('wrote', out)
