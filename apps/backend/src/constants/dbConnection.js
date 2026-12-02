/**
 * dbConnection.js
 * Backwards-compatibility re-export from central oracleConfig.js.
 */
export { getConnection, fetchActiveFinYearFromDB } from '../config/oracleConfig.js';
import oracleConfig from '../config/oracleConfig.js';
export default oracleConfig;
