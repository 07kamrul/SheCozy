"""Original questions and answers for the FAQ page. Only rules the shop really applies are stated here."""

from app.modules.content.starter.shapes import StarterFaq

# Group names double as translation keys on the website (features/content/faq-groups.ts).
ORDERS = "Orders & payment"
DELIVERY = "Delivery"
SIZES = "Sizes & fit"
RETURNS = "Returns & exchanges"

FAQS = (
    StarterFaq(
        group=ORDERS,
        question_en="How do I place an order?",
        answer_en="<p>Pick a size and colour on the product page and put the item in your cart. Want just "
        "one thing? Buy now takes you straight to checkout, where you tell us who it's for and where to "
        "bring it. You don't need an account.</p>",
        question_bn="অর্ডার করব কীভাবে?",
        answer_bn="<p>পণ্যের পাতায় সাইজ ও রং বেছে ব্যাগে রাখুন। শুধু একটি পণ্য চাইলে এখনই কিনুন চাপুন, সরাসরি "
        "চেকআউটে চলে যাবেন। সেখানে কার নামে, কোন ঠিকানায় যাবে তা লিখুন। অ্যাকাউন্ট লাগবে না।</p>",
    ),
    StarterFaq(
        group=ORDERS,
        question_en="How can I pay?",
        answer_en="<p>Cash on delivery works everywhere in Bangladesh. Checkout also shows any online "
        "payment we offer.</p>",
        question_bn="টাকা দেব কীভাবে?",
        answer_bn="<p>দেশের সব জায়গায় ক্যাশ অন ডেলিভারি আছে। অনলাইনে টাকা দেওয়ার উপায় থাকলে চেকআউটে দেখতে পাবেন।</p>",
    ),
    StarterFaq(
        group=ORDERS,
        question_en="Why did I get a code by SMS?",
        answer_en="<p>For larger cash on delivery orders we check that the order is really yours. Type the "
        "code at checkout, and never read it out to anyone who calls.</p>",
        question_bn="আমার ফোনে কোড এল কেন?",
        answer_bn="<p>বড় অঙ্কের ক্যাশ অন ডেলিভারি অর্ডারে আমরা দেখে নিই অর্ডারটি সত্যিই আপনার কি না। কোডটি চেকআউটে "
        "লিখুন। কেউ ফোন করে চাইলে কখনো বলবেন না।</p>",
    ),
    StarterFaq(
        group=ORDERS,
        question_en="Can I change or cancel my order?",
        answer_en='<p>You can cancel it in <a href="/account/orders">My orders</a> until we start preparing '
        'it. To change a size, colour or address, <a href="/contact">contact us</a> as soon as you can.</p>',
        question_bn="অর্ডার বদলানো বা বাতিল করা যায়?",
        answer_bn='<p>আমরা প্রস্তুত করা শুরু করার আগে <a href="/account/orders">আমার অর্ডার</a> থেকে বাতিল করতে '
        'পারবেন। সাইজ, রং বা ঠিকানা বদলাতে চাইলে যত তাড়াতাড়ি পারেন <a href="/contact">আমাদের জানান</a>।</p>',
    ),
    StarterFaq(
        group=DELIVERY,
        question_en="How long does delivery take?",
        answer_en="<p>Usually 1–2 days inside Dhaka and 2–4 days in the rest of the country. Checkout shows "
        "the time and the charge for your area.</p>",
        question_bn="ডেলিভারি পেতে কত দিন লাগে?",
        answer_bn="<p>সাধারণত ঢাকার ভেতরে ১–২ দিন, দেশের অন্য জায়গায় ২–৪ দিন। আপনার এলাকার সময় ও চার্জ চেকআউটে "
        "দেখানো হয়।</p>",
    ),
    StarterFaq(
        group=DELIVERY,
        question_en="Can anyone see what I ordered?",
        answer_en="<p>We pack every order in a plain box, and nothing on the outside says what is inside. "
        "Our text messages don't name your items either.</p>",
        question_bn="কী অর্ডার করেছি, তা কি কেউ বুঝতে পারবে?",
        answer_bn="<p>প্রতিটি অর্ডার সাধারণ বাক্সে যায়। ভেতরে কী আছে, বাইরে তা লেখা থাকে না। আমাদের এসএমএসেও "
        "পণ্যের নাম থাকে না।</p>",
    ),
    StarterFaq(
        group=DELIVERY,
        question_en="Where is my order?",
        answer_en='<p>Type your order number and phone number on the <a href="/track-order">tracking '
        "page</a> to see its latest step.</p>",
        question_bn="আমার অর্ডার এখন কোথায়?",
        answer_bn='<p><a href="/track-order">ট্র্যাকিং পাতায়</a> অর্ডার নম্বর ও ফোন নম্বর লিখলেই সর্বশেষ অবস্থা '
        "দেখতে পাবেন।</p>",
    ),
    StarterFaq(
        group=SIZES,
        question_en="How do I find my size?",
        answer_en="<p>Measure under your bust and around the fullest part, in inches, and compare both with "
        'the size chart on the product page. Our <a href="/page/size-guide">size guide</a> shows each '
        "step.</p>",
        question_bn="আমার সাইজ জানব কীভাবে?",
        answer_bn="<p>বুকের নিচের মাপ আর সবচেয়ে ভরাট অংশের মাপ ইঞ্চিতে নিন, তারপর পণ্যের পাতার সাইজ চার্টের সঙ্গে "
        'মেলান। আমাদের <a href="/page/size-guide">সাইজ গাইডে</a> প্রতিটি ধাপ দেখানো আছে।</p>',
    ),
    StarterFaq(
        group=SIZES,
        question_en="What if I'm between two sizes?",
        answer_en="<p>The larger one is usually more comfortable. If you're not sure, "
        '<a href="/contact">send us your measurements</a> before you order.</p>',
        question_bn="মাপ দুই সাইজের মাঝামাঝি হলে?",
        answer_bn="<p>বড় সাইজটি সাধারণত বেশি আরামদায়ক। নিশ্চিত না হলে অর্ডারের আগে "
        '<a href="/contact">আপনার মাপ আমাদের পাঠান</a>।</p>',
    ),
    StarterFaq(
        group=RETURNS,
        question_en="Can I return or exchange something?",
        answer_en="<p>Yes, if you ask within 3 days of delivery. Panties, and sets that include one, can't "
        'come back for hygiene reasons. The <a href="/page/return-policy">return policy</a> has the '
        "details.</p>",
        question_bn="পণ্য ফেরত বা বদল করা যায়?",
        answer_bn="<p>যায়, ডেলিভারির ৩ দিনের মধ্যে জানালে। স্বাস্থ্যগত কারণে প্যান্টি বা প্যান্টিসহ সেট ফেরত নেওয়া হয় না। "
        'বিস্তারিত আছে <a href="/page/return-policy">রিটার্ন পলিসিতে</a>।</p>',
    ),
    StarterFaq(
        group=RETURNS,
        question_en="What if an item arrives damaged or isn't what I ordered?",
        answer_en='<p>Tell us within 3 days, in <a href="/account/orders">My orders</a> or through the '
        '<a href="/contact">contact page</a>. Take a photo first: it helps us sort it out faster.</p>',
        question_bn="পণ্য নষ্ট বা ভুল এলে কী করব?",
        answer_bn='<p>৩ দিনের মধ্যে <a href="/account/orders">আমার অর্ডার</a> বা '
        '<a href="/contact">যোগাযোগের পাতা</a> থেকে আমাদের জানান। আগে একটি ছবি তুলে রাখুন, তাতে সমাধান দ্রুত হয়।</p>',
    ),
)
