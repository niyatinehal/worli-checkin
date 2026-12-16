"""Draws the sample ID pictures. Deliberately plain: they imitate no real document."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
OUT = Path(__file__).parent / 'sample-ids'
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'
font = lambda n, b=False: ImageFont.truetype(F % ('-Bold' if b else ''), n)
def card(name, title, lines, tint, photo=True):
    im = Image.new('RGB', (1280, 800), '#cfcabf'); d = ImageDraw.Draw(im)
    d.rounded_rectangle((70, 60, 1210, 740), 36, fill='#fffdf8', outline='#b9b4a6', width=3)
    d.rounded_rectangle((70, 60, 1210, 170), 36, fill=tint); d.rectangle((70, 130, 1210, 170), fill=tint)
    d.text((110, 88), title, font=font(42, True), fill='white')
    x = 120
    if photo:
        d.rounded_rectangle((120, 220, 380, 540), 14, fill='#dfe5df')
        d.ellipse((195, 260, 305, 370), fill='#8fa093'); d.pieslice((150, 390, 350, 640), 180, 360, fill='#8fa093'); d.rectangle((150, 541, 350, 645), fill='#fffdf8')
        x = 430
    for i, (k, v) in enumerate(lines):
        d.text((x, 220 + i * 92), k, font=font(24), fill='#6c726c'); d.text((x, 250 + i * 92), v, font=font(36, True), fill='#1d2620')
    d.text((120, 668), 'SAMPLE FOR DEMO. NOT A REAL ID', font=font(32, True), fill='#a4473b')
    im.save(OUT / f'{name}.jpg', quality=88)
card('id-front', 'Photo ID (front)', [('Name', 'Sample Guest'), ('Date of birth', '01 Jan 1990'), ('ID number', 'XXXX XXXX 0000')], '#2f6a46')
card('id-back', 'Photo ID (back)', [('Address', '1 Sample Street, Sample City'), ('PIN', '000000'), ('ID number', 'XXXX XXXX 0000')], '#2f6a46', False)
card('passport-page', 'Passport page', [('Name', 'Sample Traveller'), ('Nationality', 'Sample Country'), ('Passport number', 'X0000000'), ('Valid until', '01 Jan 2031')], '#3b4f7a')
card('visa-page', 'Visa page', [('Type', 'Tourist'), ('Valid from', '01 Dec 2026'), ('Valid until', '01 Mar 2027'), ('Visa number', 'V0000000')], '#7a5a2b', False)
