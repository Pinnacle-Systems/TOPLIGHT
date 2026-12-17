const ORACLE_DOC_ID_EXISTS_SQL = `
  SELECT 1
  FROM ONDUTY
  WHERE DOCID = :DOCID
    AND COMPCODE = :COMPCODE
    AND ROWNUM = 1
`;

export function getNextOndutyDocIdPreview(compCode, ...counts) {
  const highWaterMark = Math.max(999, ...counts);
  if (!Number.isSafeInteger(highWaterMark)) {
    throw new Error('Invalid OnDuty DocID high-water mark');
  }
  const count = highWaterMark + 1;
  if (!Number.isSafeInteger(count)) {
    throw new Error('OnDuty DocID preview exceeds the supported range');
  }
  const docId = `${compCode}/OND-${String(count).padStart(6, '0')}`;
  return { count, docId, docid: docId };
}

export async function getNextOracleOndutyDocIdSequence(connection, compCode) {
  const result = await connection.execute(
    'SELECT ONDUTY_DOCID_SEQ.NEXTVAL FROM DUAL'
  );
  const count = Number(result?.rows?.[0]?.[0]);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Oracle did not return a valid OnDuty DocID sequence value');
  }
  const docId = `${compCode}/OND-${String(count).padStart(6, '0')}`;
  return { count, docId, docid: docId };
}

export async function oracleOndutyDocIdExists(connection, docId, compCode) {
  const result = await connection.execute(ORACLE_DOC_ID_EXISTS_SQL, {
    DOCID: docId,
    COMPCODE: compCode,
  });
  if (!Array.isArray(result?.rows)) {
    throw new Error(`Oracle did not return an OnDuty DocID lookup result for ${docId}`);
  }
  return result.rows.length > 0;
}

export async function getHighestOracleOndutyDocIdCount(connection, compCode) {
  const result = await connection.execute(
    `SELECT NVL(MAX(TO_NUMBER(REGEXP_SUBSTR(DOCID, '[0-9]+$'))), 999)
     FROM ONDUTY
     WHERE COMPCODE = :COMPCODE
       AND REGEXP_LIKE(DOCID, '/OND-[0-9]+$')`,
    { COMPCODE: compCode },
  );
  const count = Number(result?.rows?.[0]?.[0]);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Oracle did not return a valid OnDuty DocID high-water mark');
  }
  return count;
}

export async function getNextAvailableOndutyDocId({
  compCode,
  client,
  oracleConnection,
  getNextSequence = getNextOracleOndutyDocIdSequence,
}) {
  while (true) {
    const candidate = await getNextSequence(oracleConnection, compCode, client);
    const localRecord = await client.on_duty.findUnique({
      where: { doc_id: candidate.docId },
      select: { id: true },
    });
    if (localRecord) continue;

    if (await oracleOndutyDocIdExists(oracleConnection, candidate.docId, compCode)) continue;
    return candidate;
  }
}
