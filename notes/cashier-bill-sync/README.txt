১) sync.js রাখুন: public/views/cashier/sync.js
২) server-block.js-এর পুরোটা কপি করে src/modules/cashier/cashier.controller.js-এ "// খাবার পৌঁছে গেলে টাইমার বন্ধ" লাইনের ঠিক ওপরে বসান।
৩) public/views/cashier/index.html-এ tables.js-এর script লাইনের নিচে:
   <script src="sync.js?v=1"></script>
৪) public/sw.js: SHELL_FILES-এ '/cashier/sync.js', যোগ করুন এবং CACHE_NAME-এর সংখ্যা ১ বাড়ান।
৫) server restart / deploy করুন, তারপর সব কম্পিউটারে Ctrl+Shift+R।
