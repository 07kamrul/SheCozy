"""Original wording for the shop's information and policy pages.

Only rules the shop really applies are stated here (3-day returns, no panty returns, cash on delivery, plain
box). Contact details are never typed in: the texts link to /contact, which shows the saved store profile.
"""

from app.modules.content.starter.shapes import StarterPage

ABOUT = StarterPage(
    slug="about-us",
    title_en="About us",
    title_bn="আমাদের সম্পর্কে",
    seo_description="Lingerie, nightwear and shapewear for women across Bangladesh, with private packing, "
    "size help and cash on delivery.",
    content_en="""
<p>Buying a bra should be private, calm and simple. This shop is for women in Bangladesh who would rather
choose lingerie, nightwear and shapewear at home, in their own time, than across a shop counter.</p>
<h2>What you can expect</h2>
<ul>
<li><strong>Privacy.</strong> Every order goes out in a plain box. Nothing on the outside says what is
inside.</li>
<li><strong>Help with your size.</strong> Product pages have a size chart in inches, and our
<a href="/page/size-guide">size guide</a> shows how to measure yourself with a tape.</li>
<li><strong>Cash on delivery.</strong> Pay when your parcel arrives, anywhere in Bangladesh.</li>
<li><strong>Clear rules.</strong> Our <a href="/page/return-policy">return policy</a> says what can come
back, and by when.</li>
</ul>
<h2>A question before you order?</h2>
<p>Ask us about a size, a colour or a fabric first. Every way to reach us is on the
<a href="/contact">contact page</a>.</p>
""",
    content_bn="""
<p>অন্তর্বাস কেনার অভিজ্ঞতা হওয়া উচিত ব্যক্তিগত, সহজ আর নিশ্চিন্ত। বাংলাদেশের যে নারীরা দোকানের কাউন্টারে
দাঁড়িয়ে নয়, বরং ঘরে বসে নিজের সময়ে অন্তর্বাস, নাইটওয়্যার আর শেপওয়্যার বেছে নিতে চান, এই দোকান তাঁদের জন্য।</p>
<h2>আমাদের কাছে যা পাবেন</h2>
<ul>
<li><strong>গোপনীয়তা।</strong> প্রতিটি অর্ডার সাধারণ বাক্সে পাঠানো হয়। ভেতরে কী আছে, বাইরে তা লেখা থাকে না।</li>
<li><strong>সাইজ বাছাইয়ে সাহায্য।</strong> পণ্যের পাতায় ইঞ্চিতে সাইজ চার্ট আছে। ফিতা দিয়ে নিজে কীভাবে মাপ
নেবেন, তা আছে আমাদের <a href="/page/size-guide">সাইজ গাইডে</a>।</li>
<li><strong>ক্যাশ অন ডেলিভারি।</strong> দেশের যেকোনো জায়গায় পণ্য হাতে পেয়ে টাকা দিন।</li>
<li><strong>পরিষ্কার নিয়ম।</strong> কী ফেরত দেওয়া যায় আর কত দিনের মধ্যে, তা লেখা আছে আমাদের
<a href="/page/return-policy">রিটার্ন পলিসিতে</a>।</li>
</ul>
<h2>অর্ডারের আগে কিছু জানতে চান?</h2>
<p>সাইজ, রং বা কাপড় নিয়ে প্রশ্ন থাকলে আগে আমাদের জিজ্ঞেস করুন। যোগাযোগের সব উপায় পাবেন
<a href="/contact">যোগাযোগের পাতায়</a>।</p>
""",
)

RETURNS = StarterPage(
    slug="return-policy",
    title_en="Returns & exchanges",
    title_bn="রিটার্ন ও এক্সচেঞ্জ",
    seo_description="Ask for a return or exchange within 3 days of delivery. See what can come back, what "
    "can't, and how to ask.",
    content_en="""
<p>If something isn't right with your order, tell us <strong>within 3 days of delivery</strong>.</p>
<h2>What you can send back</h2>
<ul>
<li>An item that arrived damaged or faulty.</li>
<li>An item you didn't order: the wrong product, size or colour.</li>
<li>An item that doesn't fit, if it's unworn and unwashed and still has its tags and packaging.</li>
</ul>
<h2>What can't come back</h2>
<p>For hygiene reasons, <strong>panties can't be returned or exchanged</strong>, and neither can sets that
include one. If one arrives damaged or isn't what you ordered, <a href="/contact">contact us</a> straight
away.</p>
<h2>How to ask</h2>
<ol>
<li>Sign in, open <a href="/account/orders">My orders</a> and choose the delivered order.</li>
<li>Press <strong>Request return or exchange</strong>, then choose the items and the reason.</li>
<li>Wait for our answer before you send anything. You can follow your request under
<a href="/account/returns">Returns</a>.</li>
</ol>
<p>Ordered without an account? <a href="/contact">Contact us</a> with your order number and the phone number
you ordered with.</p>
<h2>Exchanges and refunds</h2>
<p>Once the item is back and we've checked it, we send the exchange or pay the refund. We'll agree with you
how the refund is paid.</p>
""",
    content_bn="""
<p>অর্ডারে কোনো সমস্যা থাকলে <strong>ডেলিভারির ৩ দিনের মধ্যে</strong> আমাদের জানান।</p>
<h2>যা ফেরত দিতে পারবেন</h2>
<ul>
<li>ক্ষতিগ্রস্ত বা ত্রুটিপূর্ণ অবস্থায় পাওয়া পণ্য।</li>
<li>যা অর্ডার করেননি এমন পণ্য: ভুল পণ্য, ভুল সাইজ বা ভুল রং।</li>
<li>মাপে হয়নি এমন পণ্য, যদি তা না পরা ও না ধোয়া হয় এবং ট্যাগ ও প্যাকেট ঠিক থাকে।</li>
</ul>
<h2>যা ফেরত নেওয়া যায় না</h2>
<p>স্বাস্থ্যগত কারণে <strong>প্যান্টি ফেরত বা বদল করা যায় না</strong>, প্যান্টিসহ সেটও না। তবে এমন কোনো পণ্য
ক্ষতিগ্রস্ত অবস্থায় পেলে বা ভুল পণ্য পেলে সঙ্গে সঙ্গে <a href="/contact">আমাদের জানান</a>।</p>
<h2>কীভাবে জানাবেন</h2>
<ol>
<li>সাইন ইন করে <a href="/account/orders">আমার অর্ডার</a> খুলুন এবং ডেলিভারি পাওয়া অর্ডারটি বেছে নিন।</li>
<li><strong>রিটার্ন বা এক্সচেঞ্জ করুন</strong> চাপুন, তারপর পণ্য ও কারণ বেছে নিন।</li>
<li>আমাদের উত্তর পাওয়ার আগে কিছু পাঠাবেন না। অনুরোধের অবস্থা দেখতে পাবেন
<a href="/account/returns">রিটার্ন</a> পাতায়।</li>
</ol>
<p>অ্যাকাউন্ট ছাড়া অর্ডার করেছেন? অর্ডার নম্বর আর যে ফোন নম্বর দিয়ে অর্ডার করেছেন, তা দিয়ে
<a href="/contact">আমাদের জানান</a>।</p>
<h2>বদল ও টাকা ফেরত</h2>
<p>পণ্য ফেরত পেয়ে যাচাই করার পর আমরা বদলি পণ্য পাঠাই বা টাকা ফেরত দিই। টাকা কীভাবে ফেরত দেওয়া হবে, তা আপনার
সঙ্গে কথা বলে ঠিক করা হবে।</p>
""",
)

PRIVACY = StarterPage(
    slug="privacy-policy",
    title_en="Privacy policy",
    title_bn="প্রাইভেসি পলিসি",
    seo_description="What we keep about you, why we need it, who receives it, and how to have it corrected "
    "or deleted.",
    content_en="""
<p>This page explains what we keep about you, why we need it and what you can do about it.</p>
<h2>What we keep</h2>
<ul>
<li><strong>Your orders:</strong> your name, phone number and delivery address, your email if you give one,
what you bought and how you paid.</li>
<li><strong>Your account, if you have one:</strong> saved addresses, wishlist, reviews, questions and return
requests. Your password is stored in a scrambled form that we can't read.</li>
<li><strong>Technical details:</strong> the internet address an order came from, which helps us spot fake
orders.</li>
<li><strong>Newsletter:</strong> your email address, if you sign up.</li>
</ul>
<p>We don't see or keep card numbers. Online payments are made on the payment company's own page.</p>
<h2>Why we need it</h2>
<p>To deliver your order, answer your questions, handle returns, prevent fraud and keep our accounts.</p>
<h2>Who else receives it</h2>
<ul>
<li>The courier gets your name, phone number, address and the amount to collect.</li>
<li>The payment company handles your payment, if you pay online.</li>
<li>The SMS company delivers verification codes and order updates.</li>
</ul>
<p>We don't sell your details to anyone.</p>
<h2>Cookies</h2>
<p>The shop needs some cookies and browser storage to remember your cart, your sign-in and your language.
Tools that count visits or measure ads load only if you accept them.</p>
<h2>Your choices</h2>
<ul>
<li>Change your name and addresses under <a href="/account">My account</a>.</li>
<li>To see, correct or delete what we keep, or to leave the newsletter, <a href="/contact">contact us</a>.
We may have to keep past orders for our accounts.</li>
</ul>
""",
    content_bn="""
<p>আপনার কোন তথ্য আমরা রাখি, কেন রাখি আর আপনি কী করতে পারেন, তা এই পাতায় বলা আছে।</p>
<h2>যা রাখি</h2>
<ul>
<li><strong>অর্ডারের তথ্য:</strong> আপনার নাম, ফোন নম্বর ও ডেলিভারি ঠিকানা, দিলে ইমেইল, কী কিনেছেন আর কীভাবে
টাকা দিয়েছেন।</li>
<li><strong>অ্যাকাউন্ট থাকলে:</strong> সেভ করা ঠিকানা, উইশলিস্ট, রিভিউ, প্রশ্ন ও রিটার্নের অনুরোধ। আপনার
পাসওয়ার্ড এমনভাবে রাখা হয় যে আমরাও পড়তে পারি না।</li>
<li><strong>কারিগরি তথ্য:</strong> যে ইন্টারনেট ঠিকানা থেকে অর্ডার এসেছে। এতে ভুয়া অর্ডার ধরা সহজ হয়।</li>
<li><strong>নিউজলেটার:</strong> সাইন আপ করলে আপনার ইমেইল ঠিকানা।</li>
</ul>
<p>কার্ডের নম্বর আমরা দেখি না, রাখিও না। অনলাইন পেমেন্ট হয় পেমেন্ট কোম্পানির নিজের পাতায়।</p>
<h2>কেন দরকার</h2>
<p>অর্ডার পৌঁছে দিতে, প্রশ্নের উত্তর দিতে, রিটার্ন সামলাতে, প্রতারণা ঠেকাতে আর হিসাব রাখতে।</p>
<h2>আর কে তথ্য পায়</h2>
<ul>
<li>কুরিয়ার পায় আপনার নাম, ফোন নম্বর, ঠিকানা আর কত টাকা নিতে হবে।</li>
<li>অনলাইনে টাকা দিলে পেমেন্ট কোম্পানি তা সামলায়।</li>
<li>এসএমএস কোম্পানি ভেরিফিকেশন কোড ও অর্ডারের খবর পৌঁছে দেয়।</li>
</ul>
<p>আপনার তথ্য আমরা কারও কাছে বিক্রি করি না।</p>
<h2>কুকি</h2>
<p>আপনার ব্যাগ, সাইন ইন আর ভাষা মনে রাখতে কিছু কুকি ও ব্রাউজার স্টোরেজ দরকার হয়। ভিজিট গোনা বা বিজ্ঞাপন মাপার
টুল চালু হয় শুধু আপনি অনুমতি দিলে।</p>
<h2>আপনি যা করতে পারেন</h2>
<ul>
<li><a href="/account">আমার অ্যাকাউন্টে</a> গিয়ে নাম ও ঠিকানা বদলান।</li>
<li>আপনার তথ্য দেখতে, ঠিক করতে বা মুছতে, কিংবা নিউজলেটার বন্ধ করতে <a href="/contact">আমাদের জানান</a>।
হিসাবের জন্য পুরোনো অর্ডারের তথ্য রাখতে হতে পারে।</li>
</ul>
""",
)

TERMS = StarterPage(
    slug="terms",
    title_en="Terms & conditions",
    title_bn="শর্তাবলি",
    seo_description="The rules for ordering here: how orders are agreed, prices, payment, delivery, "
    "cancelling and reviews.",
    content_en="""
<p>These terms apply when you order from this shop.</p>
<h2>Orders</h2>
<ul>
<li>Placing an order is a request to buy. The sale is agreed when we confirm it.</li>
<li>We may call to check your details. If we can't reach you, we may cancel the order.</li>
<li>If an item turns out to be sold out or was shown at the wrong price, we'll tell you, and you can change
or cancel the order.</li>
<li>You can cancel in <a href="/account/orders">My orders</a> until we start preparing the order. After that,
<a href="/contact">contact us</a>.</li>
</ul>
<h2>Prices and payment</h2>
<ul>
<li>Prices are in Bangladeshi taka. Checkout shows the delivery charge before you place the order.</li>
<li>Pay cash on delivery, or online when checkout offers it.</li>
<li>For larger cash on delivery orders we may text you a code, so that nobody can order in your name.</li>
</ul>
<h2>Delivery</h2>
<p>Checkout shows how long delivery usually takes to your area. This is an estimate: holidays, weather and
traffic can cause delays.</p>
<h2>Sizes and colours</h2>
<p>Sizes follow the chart on the product page, in inches. We show colours as closely as we can, but every
screen is a little different.</p>
<h2>Returns</h2>
<p>See <a href="/page/return-policy">Returns &amp; exchanges</a>.</p>
<h2>Accounts and reviews</h2>
<p>Keep your password to yourself, and tell us if someone else has used your account. Please keep reviews
honest and respectful. We may hide ones that aren't.</p>
<h2>Law</h2>
<p>These terms follow the laws of Bangladesh.</p>
""",
    content_bn="""
<p>এই দোকান থেকে অর্ডার করলে নিচের শর্তগুলো প্রযোজ্য হবে।</p>
<h2>অর্ডার</h2>
<ul>
<li>অর্ডার করা মানে কেনার অনুরোধ জানানো। আমরা নিশ্চিত করলে বিক্রি চূড়ান্ত হয়।</li>
<li>তথ্য মিলিয়ে নিতে আমরা ফোন করতে পারি। আপনাকে না পেলে অর্ডার বাতিল হতে পারে।</li>
<li>কোনো পণ্য শেষ হয়ে গেলে বা ভুল দাম দেখানো হলে আমরা জানাব। তখন আপনি অর্ডার বদলাতে বা বাতিল করতে পারবেন।</li>
<li>আমরা অর্ডার প্রস্তুত করা শুরু করার আগ পর্যন্ত <a href="/account/orders">আমার অর্ডার</a> থেকে বাতিল করতে
পারবেন। এরপর <a href="/contact">আমাদের জানান</a>।</li>
</ul>
<h2>দাম ও পেমেন্ট</h2>
<ul>
<li>সব দাম বাংলাদেশি টাকায়। অর্ডার করার আগেই চেকআউটে ডেলিভারি চার্জ দেখানো হয়।</li>
<li>পণ্য হাতে পেয়ে টাকা দিন, অথবা চেকআউটে থাকলে অনলাইনে দিন।</li>
<li>বড় অঙ্কের ক্যাশ অন ডেলিভারি অর্ডারে আমরা এসএমএসে একটি কোড পাঠাতে পারি, যাতে আপনার নামে অন্য কেউ অর্ডার
করতে না পারে।</li>
</ul>
<h2>ডেলিভারি</h2>
<p>আপনার এলাকায় সাধারণত কত দিন লাগে, চেকআউটে তা দেখানো হয়। এটি আনুমানিক সময়: ছুটি, আবহাওয়া বা যানজটে দেরি হতে
পারে।</p>
<h2>সাইজ ও রং</h2>
<p>সাইজ পণ্যের পাতার চার্ট অনুযায়ী, ইঞ্চিতে। রং যতটা সম্ভব ঠিক দেখানোর চেষ্টা করি, তবে সব স্ক্রিনে একটু আলাদা দেখায়।</p>
<h2>রিটার্ন</h2>
<p><a href="/page/return-policy">রিটার্ন ও এক্সচেঞ্জ</a> দেখুন।</p>
<h2>অ্যাকাউন্ট ও রিভিউ</h2>
<p>পাসওয়ার্ড কাউকে দেবেন না। অন্য কেউ আপনার অ্যাকাউন্ট ব্যবহার করলে আমাদের জানান। রিভিউ যেন সৎ ও শালীন হয়।
তা না হলে আমরা রিভিউ লুকাতে পারি।</p>
<h2>আইন</h2>
<p>এই শর্তগুলো বাংলাদেশের আইন অনুযায়ী চলবে।</p>
""",
)

SUPPORT = StarterPage(
    slug="support-policy",
    title_en="Help & support",
    title_bn="সহায়তা",
    seo_description="Track an order, find your size, cancel, return or talk to us: where to go for each.",
    content_en="""
<p>Most things take a minute here on the site.</p>
<h2>Do it yourself</h2>
<ul>
<li><a href="/track-order">Track an order</a> with its number and your phone number.</li>
<li><a href="/page/size-guide">Find your size</a> with a tape measure.</li>
<li><a href="/account/orders">Cancel an order</a> until we start preparing it.</li>
<li><a href="/page/return-policy">Return or exchange</a> within 3 days of delivery.</li>
<li><a href="/faq">Read the common questions</a>.</li>
</ul>
<h2>Talk to us</h2>
<p>Every way to reach us is on the <a href="/contact">contact page</a>. If it's about an order, have your
order number ready.</p>
<h2>Stay safe</h2>
<p>We'll never call to ask for your password, your card or bKash PIN, or a code we texted you. If someone
does, hang up and tell us.</p>
""",
    content_bn="""
<p>বেশির ভাগ কাজ এই সাইটেই এক মিনিটে সেরে ফেলা যায়।</p>
<h2>নিজেই করুন</h2>
<ul>
<li>অর্ডার নম্বর ও ফোন নম্বর দিয়ে <a href="/track-order">অর্ডার কোথায় আছে দেখুন</a>।</li>
<li>ফিতা দিয়ে মেপে <a href="/page/size-guide">নিজের সাইজ জানুন</a>।</li>
<li>আমরা প্রস্তুত করা শুরু করার আগে <a href="/account/orders">অর্ডার বাতিল করুন</a>।</li>
<li>ডেলিভারির ৩ দিনের মধ্যে <a href="/page/return-policy">রিটার্ন বা এক্সচেঞ্জ করুন</a>।</li>
<li><a href="/faq">সাধারণ প্রশ্নগুলো পড়ুন</a>।</li>
</ul>
<h2>আমাদের সঙ্গে কথা বলুন</h2>
<p>যোগাযোগের সব উপায় আছে <a href="/contact">যোগাযোগের পাতায়</a>। অর্ডার নিয়ে কথা হলে অর্ডার নম্বরটি হাতের কাছে
রাখুন।</p>
<h2>সতর্ক থাকুন</h2>
<p>আমরা কখনো ফোন করে আপনার পাসওয়ার্ড, কার্ড বা বিকাশের পিন, কিংবা এসএমএসে পাঠানো কোড চাইব না। কেউ চাইলে ফোন কেটে
দিন এবং আমাদের জানান।</p>
""",
)

SIZE_GUIDE = StarterPage(
    slug="size-guide",
    title_en="Size guide",
    title_bn="সাইজ গাইড",
    seo_description="How to measure your bra, panty, nightwear and shapewear size at home with a tape, and "
    "how to tell if a bra fits.",
    content_en="""
<p>You need a soft measuring tape and a mirror. Measure in inches, over bare skin or a thin, unpadded bra.</p>
<h2>Your bra size</h2>
<ol>
<li><strong>Under the bust.</strong> Wrap the tape around your ribs, right under your bust. Keep it level and
snug, and read it as you breathe out.</li>
<li><strong>Over the bust.</strong> Measure around the fullest part. Keep the tape level and don't pull it
tight.</li>
<li><strong>Compare.</strong> Find both numbers in the size chart on the product page. Charts differ from one
style to another, so check each time.</li>
</ol>
<h2>Panties, nightwear and shapewear</h2>
<ul>
<li><strong>Waist:</strong> the narrowest part, usually just above your belly button.</li>
<li><strong>Hips:</strong> the widest part, with your feet together.</li>
<li><strong>Between two sizes?</strong> Choose the larger one. Shapewear that's too small rolls up and
pinches, and it doesn't shape you better.</li>
</ul>
<h2>Does it fit?</h2>
<ul>
<li>The band sits level all the way round, and two fingers fit under it.</li>
<li>The cups lie smooth, with no gaps and nothing spilling over.</li>
<li>The straps stay up without digging in. The band should do most of the work.</li>
</ul>
<h2>Close, but not quite?</h2>
<p>If the cups fit but the band is tight, go up one band size and down one cup, for example from 34C to 36B.
If the band is loose, do the opposite: from 36B to 34C.</p>
<p>Still unsure? <a href="/contact">Send us your two measurements</a> before you order.</p>
""",
    content_bn="""
<p>একটি নরম মাপার ফিতা আর আয়না হলেই চলবে। ইঞ্চিতে মাপুন, খালি গায়ে বা পাতলা, প্যাড ছাড়া ব্রা পরে।</p>
<h2>ব্রার সাইজ</h2>
<ol>
<li><strong>বুকের নিচে।</strong> ঠিক বুকের নিচে পাঁজর ঘিরে ফিতা ধরুন। ফিতা সমান ও আঁটসাঁট রাখুন, শ্বাস ছেড়ে মাপ
পড়ুন।</li>
<li><strong>বুকের ভরাট অংশ।</strong> সবচেয়ে ভরাট অংশ ঘিরে মাপুন। ফিতা সমান রাখুন, টেনে ধরবেন না।</li>
<li><strong>মিলিয়ে নিন।</strong> পণ্যের পাতার সাইজ চার্টে দুটি মাপ মেলান। একেক ধরনের পণ্যের চার্ট একেক রকম হতে
পারে, তাই প্রতিবার দেখে নিন।</li>
</ol>
<h2>প্যান্টি, নাইটওয়্যার ও শেপওয়্যার</h2>
<ul>
<li><strong>কোমর:</strong> সবচেয়ে সরু অংশ, সাধারণত নাভির একটু ওপরে।</li>
<li><strong>হিপ:</strong> দুই পা একসঙ্গে রেখে সবচেয়ে চওড়া অংশ।</li>
<li><strong>দুই সাইজের মাঝামাঝি?</strong> বড়টি নিন। খুব ছোট শেপওয়্যার গুটিয়ে যায় ও চাপ দেয়, তাতে গড়ন ভালো
দেখায় না।</li>
</ul>
<h2>ঠিকমতো ফিট হয়েছে?</h2>
<ul>
<li>ব্যান্ড চারদিকে সমান থাকে এবং ব্যান্ডের নিচে দুটি আঙুল ঢোকে।</li>
<li>কাপ মসৃণভাবে বসে, কোথাও ফাঁকা থাকে না, কিছু উপচেও পড়ে না।</li>
<li>স্ট্র্যাপ কাঁধে দেবে না গিয়ে জায়গায় থাকে। বেশির ভাগ ভার ব্যান্ডেরই নেওয়ার কথা।</li>
</ul>
<h2>প্রায় ঠিক, তবু একটু অমিল?</h2>
<p>কাপ ঠিক কিন্তু ব্যান্ড টাইট হলে ব্যান্ড এক সাইজ বড় আর কাপ এক সাইজ ছোট নিন, যেমন 34C থেকে 36B। ব্যান্ড ঢিলা হলে
উল্টোটা করুন: 36B থেকে 34C।</p>
<p>তবু নিশ্চিত নন? অর্ডারের আগে <a href="/contact">দুটি মাপ আমাদের পাঠান</a>।</p>
""",
)

PAGES = (ABOUT, RETURNS, PRIVACY, TERMS, SUPPORT, SIZE_GUIDE)
