// কিছু নেটওয়ার্কের DNS mongodb+srv খুঁজে দিতে পারে না (querySrv ECONNREFUSED); অ্যাপের মতো Google/Cloudflare DNS ব্যবহার
require('dns').setServers(['8.8.8.8', '1.1.1.1']);
