// Additive and repeatable: existing receipt columns and original files stay intact.
export function ensureExpensePhotoSchema(db) {
  for (const table of ['cash_float_transactions', 'admin_expense_records']) {
    const columns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name))
    for (const [column, definition] of Object.entries({
      payment_proof_storage_key: 'TEXT',
      payment_proof_original_name: 'TEXT',
      payment_proof_content_type: 'TEXT',
      payment_proof_size_bytes: 'INTEGER CHECK(payment_proof_size_bytes>0 OR payment_proof_size_bytes IS NULL)',
    })) {
      if (!columns.has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }
}
