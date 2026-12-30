"""Original blog posts the shop starts with. Their category slugs come from app.seed.BLOG_CATEGORIES."""

from app.modules.content.starter.shapes import StarterPost

LOCALE = "en"

FIT = StarterPost(
    slug="how-to-tell-if-your-bra-fits",
    title="How to tell if your bra really fits",
    excerpt="A two-minute check in front of the mirror, and what to change if something feels off.",
    category_slug="life-style",
    content_html="""
<p>A bra that fits is easy to forget about. If you spend the day pulling up a strap or can't wait to take it
off, the size or the shape is probably wrong. Stand in front of a mirror and go through these checks.</p>
<h2>1. The band is level</h2>
<p>Turn sideways. The band should run straight around you, at the same height front and back. If it climbs up
your back, it's too loose. Try one band size smaller and one cup larger.</p>
<h2>2. Two fingers fit under it</h2>
<p>Slide two fingers under the band at the back. No room at all means it's too tight. Room for a whole hand
means it's too loose. A new bra should feel right on the loosest hook, so that you can tighten it as it
stretches.</p>
<h2>3. The cups lie flat</h2>
<p>Lean forward, settle into the cups and stand up again. Gaps at the top mean the cup is too big or too deep
for your shape. If anything spills over the edge, go up a cup.</p>
<h2>4. The straps stay put</h2>
<p>Straps shouldn't slip, and they shouldn't leave marks. If they dig in, the band isn't holding enough.
Loosening the straps won't fix that, but a firmer band will.</p>
<h2>5. You can move</h2>
<p>Raise both arms, bend down and twist. If the band stays where it is, you've found your size.</p>
<p>Not there yet? Measure again with our <a href="/page/size-guide">size guide</a>. Bodies change with time,
so your size from last year may not be your size today.</p>
""",
)

CARE = StarterPost(
    slug="how-to-wash-lace-satin-and-cotton",
    title="How to wash lace, satin and cotton so they last",
    excerpt="Cool water, a little soap and no dryer: simple care for the pieces you wear most.",
    category_slug="care-hygiene",
    content_html="""
<p>Heat, rough spinning and strong detergent wear lingerie out faster than wearing it does. A few minutes of
hand washing keeps the stretch in the band and the shine on the satin.</p>
<h2>Lace</h2>
<p>Soak it for ten minutes in cool water with a little mild soap, then press the water through gently. Don't
rub, because lace catches and tears. Rinse until the water runs clear.</p>
<h2>Satin</h2>
<p>Wash satin inside out in cool water, on its own the first time, in case the colour runs. Don't wring it.
Roll it in a towel to take the water out. If it needs ironing, use low heat on the inside.</p>
<h2>Cotton</h2>
<p>Everyday cotton can go in the machine on a cool, gentle cycle. Put bras in a mesh bag and close the hooks
first, so that they don't catch on anything else.</p>
<h2>Drying</h2>
<p>Dry everything flat or on a line in the shade. Strong sun fades colours, and a dryer damages elastic. Hang
a bra by the middle, not by a strap, so that the straps keep their length.</p>
<h2>How often?</h2>
<p>Wash panties after every wear. A bra can usually go two or three wears between washes, or fewer in hot
weather. Having a few to rotate gives the elastic time to recover.</p>
""",
)

OUTFITS = StarterPost(
    slug="what-to-wear-under-a-saree-kameez-or-t-shirt",
    title="What to wear under a saree, a kameez and a T-shirt",
    excerpt="Match the bra to the neckline and the fabric, and the outfit does the rest.",
    category_slug="life-style",
    content_html="""
<p>The right bra depends on what goes over it. Before you choose, look at two things: how low or open the
neckline is, and how thin the fabric is.</p>
<h2>Under a saree blouse</h2>
<p>For a deep back or wide neck, look for a strapless bra or one with straps you can move. Many tailors can
also sew cups into the blouse. Try the blouse on with the bra you'll wear with it before the last fitting.</p>
<h2>Under a kameez</h2>
<p>Thin cotton and lawn show colours and seams. A smooth bra close to your own skin tone shows less than a
white one. For everyday wear, soft cotton is comfortable in the heat.</p>
<h2>Under a T-shirt</h2>
<p>Pick smooth, seamless cups. A lightly padded bra gives a clean line, while lace can show through a thin
knit.</p>
<h2>Under party wear</h2>
<p>For off-shoulder or backless dresses, practise wearing your choice at home for an hour first. If it slips
while you dance in your room, it will slip at the wedding too.</p>
<p>Not sure about a style? <a href="/contact">Ask us</a>, and tell us what you're planning to wear it
with.</p>
""",
)

POSTS = (FIT, CARE, OUTFITS)
