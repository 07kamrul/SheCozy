"""Original blog posts the shop starts with. Their category slugs come from app.seed.BLOG_CATEGORIES."""

from app.modules.content.starter.shapes import StarterPost

LOCALE = "en"

FIT = StarterPost(
    slug="how-to-tell-if-your-bra-fits",
    title="How to tell if your bra really fits",
    title_bn="ব্রা ঠিকমতো ফিট হয়েছে কি না, বুঝবেন যেভাবে",
    excerpt="A two-minute check in front of the mirror, and what to change if something feels off.",
    excerpt_bn="আয়নার সামনে দুই মিনিটে মিলিয়ে নিন। কোথাও গরমিল মনে হলে কী বদলাবেন, তা-ও জানুন।",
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
    content_html_bn="""
<p>ঠিকমতো ফিট হওয়া ব্রার কথা পরার পর আর মনেই থাকে না। সারা দিন যদি স্ট্র্যাপ টেনে তুলতে হয়, কিংবা কখন খুলবেন সেই
অপেক্ষায় থাকেন, তাহলে সাইজ বা গড়নে সম্ভবত গরমিল আছে। আয়নার সামনে দাঁড়িয়ে একে একে মিলিয়ে নিন।</p>
<h2>১. ব্যান্ড চারদিকে সমান</h2>
<p>পাশ ফিরে দাঁড়ান। ব্যান্ড সামনে ও পেছনে একই উচ্চতায় সোজা থাকার কথা। পেছনে ওপরের দিকে উঠে গেলে ব্যান্ড বেশি
ঢিলা। ব্যান্ড এক সাইজ ছোট আর কাপ এক সাইজ বড় নিয়ে দেখুন।</p>
<h2>২. ব্যান্ডের নিচে দুটি আঙুল ঢোকে</h2>
<p>পেছনে ব্যান্ডের নিচে দুটি আঙুল ঢুকিয়ে দেখুন। একটুও জায়গা না থাকলে ব্যান্ড বেশি টাইট, পুরো হাত ঢুকে গেলে বেশি
ঢিলা। নতুন ব্রা সবচেয়ে ঢিলা হুকে ঠিকঠাক লাগা উচিত, যাতে পরে ঢিলা হয়ে এলে টাইট করে নেওয়া যায়।</p>
<h2>৩. কাপ মসৃণ থাকে</h2>
<p>সামনে ঝুঁকে কাপের ভেতরে বুক ঠিকমতো বসিয়ে নিন, তারপর সোজা হয়ে দাঁড়ান। ওপরের দিকে ফাঁকা থাকলে কাপটি বড়, অথবা আপনার
গড়নের তুলনায় বেশি গভীর। কিনারা দিয়ে কিছু বেরিয়ে এলে কাপ এক সাইজ বড় নিন।</p>
<h2>৪. স্ট্র্যাপ জায়গায় থাকে</h2>
<p>স্ট্র্যাপ কাঁধ থেকে পিছলে পড়ার কথা নয়, দাগ ফেলারও কথা নয়। কাঁধে দেবে গেলে বুঝবেন, ব্যান্ড যথেষ্ট ভার নিচ্ছে
না। স্ট্র্যাপ ঢিলা করলে এর সমাধান হবে না, আরেকটু আঁটসাঁট ব্যান্ডে হবে।</p>
<h2>৫. সহজে নড়াচড়া করা যায়</h2>
<p>দুই হাত ওপরে তুলুন, নিচু হোন, শরীর ঘোরান। ব্যান্ড জায়গা থেকে না সরলে বুঝবেন, নিজের সাইজ পেয়ে গেছেন।</p>
<p>এখনো মিলছে না? আমাদের <a href="/page/size-guide">সাইজ গাইড</a> দেখে আবার মেপে নিন। সময়ের সঙ্গে শরীর বদলায়,
তাই গত বছরের সাইজ আজ আপনার সাইজ না-ও হতে পারে।</p>
""",
)

CARE = StarterPost(
    slug="how-to-wash-lace-satin-and-cotton",
    title="How to wash lace, satin and cotton so they last",
    title_bn="লেস, সাটিন ও কটন কীভাবে ধুলে বেশি দিন ভালো থাকে",
    excerpt="Cool water, a little soap and no dryer: simple care for the pieces you wear most.",
    excerpt_bn="ঠান্ডা পানি আর অল্প সাবান, ড্রায়ার নয়: সবচেয়ে বেশি যা পরেন, তার সহজ যত্ন।",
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
    content_html_bn="""
<p>গরম পানি, জোরে ঘোরানো আর কড়া ডিটারজেন্টে অন্তর্বাস যত তাড়াতাড়ি নষ্ট হয়, পরলে তত হয় না। কয়েক মিনিট সময় নিয়ে
হাতে ধুলে ব্যান্ডের ইলাস্টিক আর সাটিনের ঝলক দুটোই টিকে থাকে।</p>
<h2>লেস</h2>
<p>ঠান্ডা পানিতে অল্প মৃদু সাবান মিশিয়ে দশ মিনিট ভিজিয়ে রাখুন, তারপর আলতো করে চেপে ধুয়ে নিন। ঘষবেন না, লেস আটকে
ছিঁড়ে যেতে পারে। পানি পরিষ্কার না হওয়া পর্যন্ত ধুতে থাকুন।</p>
<h2>সাটিন</h2>
<p>সাটিন উল্টো করে ঠান্ডা পানিতে ধুয়ে নিন। রং উঠতে পারে, তাই প্রথমবার আলাদা ধোবেন। মোচড়াবেন না, তোয়ালেতে মুড়ে
পানি শুষে নিন। ইস্ত্রি করতে হলে উল্টো পিঠে কম তাপে করুন।</p>
<h2>কটন</h2>
<p>রোজকার কটন মেশিনে ঠান্ডা পানিতে হালকা করে ধোয়া যায়। ব্রার হুক আটকে জালির ব্যাগে ভরে নিন, যাতে অন্য কাপড়ে না
বাধে।</p>
<h2>শুকানো</h2>
<p>সবকিছু সমান জায়গায় বিছিয়ে বা ছায়ায় দড়িতে শুকান। কড়া রোদে রং ফিকে হয়, আর ড্রায়ারে ইলাস্টিক নষ্ট হয়। ব্রা
স্ট্র্যাপ ধরে নয়, মাঝখান ধরে ঝোলান। তাতে স্ট্র্যাপ লম্বা হয়ে যায় না।</p>
<h2>কত দিন পরপর?</h2>
<p>প্যান্টি প্রতিবার পরার পর ধুয়ে নিন। ব্রা সাধারণত দুই-তিনবার পরার পর ধুলেই চলে, গরমে আরও আগে। কয়েকটি পালা করে
পরলে ইলাস্টিক আগের অবস্থায় ফেরার সময় পায়।</p>
""",
)

OUTFITS = StarterPost(
    slug="what-to-wear-under-a-saree-kameez-or-t-shirt",
    title="What to wear under a saree, a kameez and a T-shirt",
    title_bn="শাড়ি, কামিজ ও টি-শার্টের নিচে কোন ব্রা পরবেন",
    excerpt="Match the bra to the neckline and the fabric, and the outfit does the rest.",
    excerpt_bn="গলার কাট আর কাপড় দেখে ব্রা বাছুন, বাকিটা পোশাকই সামলে নেবে।",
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
    content_html_bn="""
<p>কোন ব্রা মানাবে, তা নির্ভর করে ওপরে কী পরছেন তার ওপর। বাছার আগে দুটি জিনিস দেখুন: গলা কতটা নিচু বা খোলা, আর
কাপড় কতটা পাতলা।</p>
<h2>শাড়ির ব্লাউজের নিচে</h2>
<p>পিঠ বেশি খোলা বা গলা চওড়া হলে স্ট্র্যাপলেস ব্রা নিন, অথবা এমন ব্রা, যার স্ট্র্যাপ সরানো যায়। অনেক দরজি ব্লাউজের
ভেতরেই কাপ সেলাই করে দেন। শেষবার মাপ দেওয়ার আগে যে ব্রা পরবেন, সেটির ওপরেই ব্লাউজটি পরে দেখুন।</p>
<h2>কামিজের নিচে</h2>
<p>পাতলা কটন ও লন কাপড়ের ওপর দিয়ে ভেতরের রং আর সেলাই ফুটে ওঠে। সাদা ব্রার চেয়ে নিজের ত্বকের কাছাকাছি রঙের মসৃণ ব্রা কম বোঝা যায়।
রোজ পরার জন্য গরমে নরম কটনই আরামদায়ক।</p>
<h2>টি-শার্টের নিচে</h2>
<p>মসৃণ, সেলাইহীন কাপ বাছুন। হালকা প্যাডের ব্রায় গড়ন পরিপাটি দেখায়, আর পাতলা নিট কাপড়ে লেস ফুটে উঠতে পারে।</p>
<h2>পার্টির পোশাকের নিচে</h2>
<p>অফ-শোল্ডার বা পিঠখোলা পোশাকের সঙ্গে যা পরবেন, আগে বাড়িতে এক ঘণ্টা পরে থেকে দেখুন। নিজের ঘরে নাচার সময় সরে গেলে
বিয়েবাড়িতেও সরে যাবে।</p>
<p>কোন ধরনটি নেবেন, বুঝতে পারছেন না? কীসের সঙ্গে পরবেন তা জানিয়ে <a href="/contact">আমাদের জিজ্ঞেস
করুন</a>।</p>
""",
)

POSTS = (FIT, CARE, OUTFITS)
