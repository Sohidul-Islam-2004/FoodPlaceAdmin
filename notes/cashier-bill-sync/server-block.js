// চলমান (সেভ না হওয়া) বিল: সব কম্পিউটারে একই তালিকা
const Draft = mongoose.models.Draft || mongoose.model('Draft', new mongoose.Schema({
  _id: String, section: String, data: Object, rev: Number,
  deletedAt: { type: Date, expires: 2 * 24 * 60 * 60 } // বন্ধ হওয়া বিল দুই দিন পরে মুছে যায়
}, { minimize: false }));
const draftOut = d => ({ id: d._id, rev: d.rev, data: d.data, deleted: !!d.deletedAt });

app.get('/api/drafts', ah(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ drafts: (await Draft.find(sectionBillFilter(req.user)).lean()).map(draftOut) });
}));

app.put('/api/drafts/:id', ah(async (req, res) => {
  const { data, rev } = req.body;
  if (!data || !Array.isArray(data.cart) || data.cart.length > 300) return res.status(400).json({ error: 'বিলের তথ্য ঠিক নয়।' });
  const id = String(req.params.id), section = resolveBillSection(req.user, req.body.section);
  if (!rev) {
    try { return res.json({ rev: (await Draft.create({ _id: id, section, data, rev: 1 })).rev }); }
    catch (error) { if (error.code !== 11000) throw error; }
  } else {
    // rev মিললে তবেই লেখা হয়, তাই একজনের বদল আরেকজন চাপা দেয় না
    const saved = await Draft.findOneAndUpdate({ _id: id, rev, deletedAt: null, ...sectionBillFilter(req.user) }, { $set: { data }, $inc: { rev: 1 } }, { new: true });
    if (saved) return res.json({ rev: saved.rev });
  }
  const now = await Draft.findOne({ _id: id, ...sectionBillFilter(req.user) }).lean();
  if (!now) return res.status(409).json({ error: 'বিলটি পাওয়া যায়নি।' });
  res.json({ conflict: true, draft: draftOut(now) });
}));

app.delete('/api/drafts/:id', ah(async (req, res) => {
  await Draft.updateOne({ _id: req.params.id, ...sectionBillFilter(req.user) }, { $set: { deletedAt: new Date() }, $inc: { rev: 1 } });
  res.json({ ok: true });
}));

