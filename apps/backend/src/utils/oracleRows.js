/**
 * Maps an OracleDB query result (`{ rows, metaData }`) into an array of plain
 * objects keyed by each column's `metaData[i].name`.
 */
export function mapOracleRows(result) {
  if (!Array.isArray(result?.rows) || !Array.isArray(result?.metaData)) {
    return [];
  }

  return result.rows.map((row) => {
    const keyValuePair = {};
    result.metaData.forEach((col, index) => {
      keyValuePair[col.name] = row[index];
    });
    return keyValuePair;
  });
}

export default mapOracleRows;
