import path from "path";
import formatDateToOracle from "./oracleDateFormat.js";



const currentDate = formatDateToOracle(new Date()).split(' ')[0];
export const jsonFilePaths =(date)=> date ? path.join(process.cwd(),".",'locations', `${date}.json`) :  path.join(process.cwd(),".",'locations', `${currentDate}.json`);
export const compressedFilePaths=(date)=> date ? path.join(process.cwd(),".",'locations', `${date}.text.gz`)  : path.join(process.cwd(),".",'locations', `${currentDate}.text.gz`)