/**
 * Saves a new document with the next sequential id of the form PREFIX-YYYY-NNNN.
 *
 * The id is derived from the highest existing id for the current year, so two
 * requests arriving at the same time can compute the same id. The unique index
 * on `field` rejects the second insert with E11000; in that case the id is
 * recomputed and the save retried.
 *
 * @param {import('mongoose').Model} Model
 * @param {string} field     - id field name, e.g. 'case_id'
 * @param {string} prefix    - id prefix, e.g. 'CAS'
 * @param {(id: string) => object} buildDoc - returns the document fields for a given id
 * @param {number} [maxAttempts=5]
 */
export async function saveWithSequentialId(Model, field, prefix, buildDoc, maxAttempts = 5) {
  const year = new Date().getFullYear();
  for (let attempt = 1; ; attempt++) {
    const last = await Model.findOne({ [field]: new RegExp(`^${prefix}-${year}-`) })
      .sort({ [field]: -1 })
      .lean();
    const match = last?.[field]?.match(new RegExp(`^${prefix}-\\d{4}-(\\d+)$`));
    const next = (match ? parseInt(match[1], 10) : 0) + 1;
    const id = `${prefix}-${year}-${String(next).padStart(4, '0')}`;

    try {
      return await new Model(buildDoc(id)).save();
    } catch (err) {
      const duplicateId = err?.code === 11000 && (err.keyPattern?.[field] || String(err.message || '').includes(field));
      if (!duplicateId || attempt >= maxAttempts) throw err;
    }
  }
}
