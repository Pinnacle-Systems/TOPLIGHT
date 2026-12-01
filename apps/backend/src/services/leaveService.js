import moment from "moment";
import { prisma_Connector } from "../config/prisma.config.js";
import { getConnection, fetchActiveFinYearFromDB } from "../constants/dbConnection.js";
import formatDateToOracle from "../utils/oracleDateFormat.js";
import { generateNumericId } from "../utils/idGenerator.js";
import { log } from "node:console";// Function exported through global db configuration now
import { mapLeave, mapLeaveSingle } from "../utils/responseMapper.js";
import { logServiceError } from "../utils/logger.js";


export async function get(req, res) {
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
        select * from (select finyr  from GTFINANCIALYEAR order by finyr desc) finyr     
        where rownum <= 3
     `)
        let resp = result.rows.map(po => ({
            finYear: po[0]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('LeaveService:get', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}







export async function getLeaves(req, res) {
     const Idcard= req?.query?.Idcard
     
     const fromdate=req?.query?.fromdate
    const todate=req?.query?.todate
    const  COMPCODE=String(req?.headers?.compcode).toUpperCase()
  

     
    // const oracleFromDate = moment(fromdate).format('YYYY-MM-DD');
    //     const oracleToDate = moment(todate).format('YYYY-MM-DD');
      
    
    const connection = await getConnection(res)
    
      try {
        const sql =
            ` SELECT A.IDCARD IDCARD1,L.EMPNAME,L.PAYCAT,L.LOP,L.REQDATE,L.REQID,L.LTYPE,L.LTAKEN,L.REASON,
            L.FROMDATE LFROMDATE,L.TODATE LTODATE,L.NDAYS,L.AVAILLEAVES,M.LIDCARD,M.LDATE,M.LDAY,M.PAYPERIOD,M.LHDAY HALFDAY,M.NOTE1,M.SLN
            FROM HRLEAVEREQMAST L
            JOIN HRLEAVEREQDETAIL M ON L.HRLEAVEREQMASTID=M.HRLEAVEREQMASTID
            JOIN GTCOMPMAST I ON I.GTCOMPMASTID=L.COMPCODE
            JOIN HREMPLOYDETAILS A ON A.HREMPLOYDETAILSID=L.IDCARD
            WHERE M.LDATE BETWEEN TO_DATE(:FROMDATE, 'DD-MM-YYYY') AND TO_DATE(:TODATE, 'DD-MM-YYYY')
            AND I.COMPCODE = :COMPCODE
            AND (A.IDCARD = :IDCARD OR :IDCARD = 'ALL')
            ORDER BY M.LIDCARD, L.EMPNAME`
        const result = await connection.execute(sql,{FROMDATE:String(fromdate),TODATE:String(todate),COMPCODE,IDCARD:Idcard??"ALL"})


       


          const transformedResult = result?.rows?.map(row => {
            const keyValuePair = {};
            // Assuming the first row contains the column names
            result.metaData.forEach((col, index) => {
              keyValuePair[col.name] = row[index];
            });
            return keyValuePair;
           });
        
        
     
        
        console.log(transformedResult);
        
        
        return res.json({ statusCode: 0, data:transformedResult })
    }
    catch (err) {
        logServiceError('LeaveService:getLeaves', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}


export async function get_leave_available(req, res){
    const connection = await getConnection(res)
   const Idcard=req?.query?.Idcard
   console.log(Idcard);
   
    const Year=req?.query?.Year
    const  COMPCODE=String(req?.headers?.compcode).toUpperCase()
    const options = {
        year: 'numeric',    // Day of the month (e.g., 3)
        month: 'long'      // Full month name (e.g., September)
      };
       const currentDate = new Date();
     currentDate?.setDate(1)
      currentDate.setMonth(currentDate.getMonth()); // Subtract 1 month
      
      // Format the date using toLocaleDateString
      const formattedDate = currentDate.toLocaleDateString('en-GB', options);
        var year= Year ||  formattedDate?.slice(-2)

    try {
        const activeFinYear = await fetchActiveFinYearFromDB(connection);
        const result = await connection.execute(  Idcard ?
             `SELECT IDCARD,FNAME,PAYCAT,LCODE,LDESC,SUM(LCOUNT) AVL,SUM(LT) LT,SUM(LCOUNT)-SUM(LT) LBAL 
FROM (SELECT A.FINYEAR FINYR,A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,B.LDAYS AVL,0 LT,B.LDAYS LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ < A.STDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT) AND DD.COMPCODE = F.COMPCODE
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE  
WHERE A.FINYEAR = :FINYEAR AND B.COMPCODE1 = :COMPCODE
UNION ALL
SELECT A.FINYEAR FINYR,B.LCODE,B.LDESC,D.IDCARD,C.FNAME, CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END AVL,
CASE WHEN A.LTYPE NOT IN 'OPB' THEN CASE WHEN A.LTYPE NOT IN 'LRQ' THEN (0-A.OPBAL) ELSE A.OPBAL END ELSE 0 END LT,
 CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END  LCOUNT,A.PAYCAT
FROM HRLEAVEREGMAST A,HRLEAVECODEMAST B,HREMPLOYMAST C,HREMPLOYDETAILS D
WHERE A.LEAVETYPE=B.LCODE AND C.HREMPLOYMASTID=D.HREMPLOYMASTID AND A.IDCARD=C.HREMPLOYMASTID
AND A.FINYEAR=:FINYEAR AND A.COMPCODE = :COMPCODE
UNION ALL
SELECT A.FINYEAR FINYR,A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END  AVL,0 LT,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ BETWEEN A.STDT AND A.ENDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT)
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE AND DD.COMPCODE = F.COMPCODE  
WHERE A.FINYEAR = :FINYEAR AND B.COMPCODE1 = :COMPCODE AND B.FRM1 > 0
)  where IDCARD=:ID
GROUP BY LCODE,LDESC,IDCARD,FNAME,PAYCAT
ORDER BY TO_NUMBER(IDCARD),LCODE` : `
        SELECT IDCARD,FNAME,PAYCAT,LCODE,LDESC,SUM(LCOUNT) AVL,SUM(LT) LT,SUM(LCOUNT)-SUM(LT) LBAL 
FROM (SELECT A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,B.LDAYS AVL,0 LT,B.LDAYS LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ < A.STDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT) AND DD.COMPCODE = F.COMPCODE
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE  
WHERE  B.COMPCODE1 = :COMPCODE
UNION ALL
SELECT B.LCODE,B.LDESC,D.IDCARD,C.FNAME, CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END AVL,
CASE WHEN A.LTYPE NOT IN 'OPB' THEN CASE WHEN A.LTYPE NOT IN 'LRQ' THEN (0-A.OPBAL) ELSE A.OPBAL END ELSE 0 END LT,
 CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END  LCOUNT,A.PAYCAT
FROM HRLEAVEREGMAST A,HRLEAVECODEMAST B,HREMPLOYMAST C,HREMPLOYDETAILS D
WHERE A.LEAVETYPE=B.LCODE AND C.HREMPLOYMASTID=D.HREMPLOYMASTID AND A.IDCARD=C.HREMPLOYMASTID
AND  A.COMPCODE = :COMPCODE
UNION ALL
SELECT A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END  AVL,0 LT,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ BETWEEN A.STDT AND A.ENDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT)
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE AND DD.COMPCODE = F.COMPCODE  
WHERE  B.COMPCODE1 = :COMPCODE AND B.FRM1 > 0
)
GROUP BY LCODE,LDESC,IDCARD,FNAME,PAYCAT
ORDER BY TO_NUMBER(IDCARD),LCODE`,Idcard ? {FINYEAR:activeFinYear,COMPCODE,ID:Idcard} : {COMPCODE})   





const transformedResult = result?.rows?.map(row => {
        const keyValuePair = {};
        // Assuming the first row contains the column names
        result.metaData.forEach((col, index) => {
          keyValuePair[col.name] = row[index];
        });
        return keyValuePair;
       });
       


       console.log("LOAD",transformedResult);
       
    
        return res.json({ statusCode: 0, data:transformedResult })
    }
    catch (err) {
        logServiceError('LeaveService:get_leave_available', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }

}

export async function get_lcode_leave_available(req, res){
    const connection = await getConnection(res)
    const Idcard = req?.query?.Idcard
    const LCODE = req?.query?.LCODE  // âœ… Added LCODE param
    const Year = req?.query?.Year
    const COMPCODE = String(req?.headers?.compcode).toUpperCase()

    const options = { year: 'numeric', month: 'long' };
    const currentDate = new Date();
    currentDate?.setDate(1)
    currentDate.setMonth(currentDate.getMonth());
    const formattedDate = currentDate.toLocaleDateString('en-GB', options);
    var year = Year || formattedDate?.slice(-2)

    try {
        const activeFinYear = await fetchActiveFinYearFromDB(connection);
        const result = await connection.execute(
            Idcard ?
            `SELECT IDCARD,FNAME,PAYCAT,LCODE,LDESC,SUM(LCOUNT) AVL,SUM(LT) LT,SUM(LCOUNT)-SUM(LT) LBAL 
FROM (SELECT A.FINYEAR FINYR,A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,B.LDAYS AVL,0 LT,B.LDAYS LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ < A.STDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT) AND DD.COMPCODE = F.COMPCODE
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE  
WHERE A.FINYEAR = :FINYEAR AND B.COMPCODE1 = :COMPCODE
UNION ALL
SELECT A.FINYEAR FINYR,B.LCODE,B.LDESC,D.IDCARD,C.FNAME, CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END AVL,
CASE WHEN A.LTYPE NOT IN 'OPB' THEN CASE WHEN A.LTYPE NOT IN 'LRQ' THEN (0-A.OPBAL) ELSE A.OPBAL END ELSE 0 END LT,
CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END LCOUNT,A.PAYCAT
FROM HRLEAVEREGMAST A,HRLEAVECODEMAST B,HREMPLOYMAST C,HREMPLOYDETAILS D
WHERE A.LEAVETYPE=B.LCODE AND C.HREMPLOYMASTID=D.HREMPLOYMASTID AND A.IDCARD=C.HREMPLOYMASTID
AND A.FINYEAR=:FINYEAR AND A.COMPCODE = :COMPCODE
UNION ALL
SELECT A.FINYEAR FINYR,A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END AVL,0 LT,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ BETWEEN A.STDT AND A.ENDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT)
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE AND DD.COMPCODE = F.COMPCODE  
WHERE A.FINYEAR = :FINYEAR AND B.COMPCODE1 = :COMPCODE AND B.FRM1 > 0
) WHERE IDCARD = :ID
  ${LCODE ? 'AND LCODE = :LCODE' : ''}   -- âœ… LCODE filter added at outer WHERE
GROUP BY LCODE,LDESC,IDCARD,FNAME,PAYCAT
ORDER BY TO_NUMBER(IDCARD),LCODE`
            :
            `SELECT IDCARD,FNAME,PAYCAT,LCODE,LDESC,SUM(LCOUNT) AVL,SUM(LT) LT,SUM(LCOUNT)-SUM(LT) LBAL 
FROM (SELECT A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,B.LDAYS AVL,0 LT,B.LDAYS LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ < A.STDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT) AND DD.COMPCODE = F.COMPCODE
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE  
WHERE B.COMPCODE1 = :COMPCODE
UNION ALL
SELECT B.LCODE,B.LDESC,D.IDCARD,C.FNAME, CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END AVL,
CASE WHEN A.LTYPE NOT IN 'OPB' THEN CASE WHEN A.LTYPE NOT IN 'LRQ' THEN (0-A.OPBAL) ELSE A.OPBAL END ELSE 0 END LT,
CASE WHEN A.LTYPE IN 'OPB' THEN A.OPBAL ELSE 0 END LCOUNT,A.PAYCAT
FROM HRLEAVEREGMAST A,HRLEAVECODEMAST B,HREMPLOYMAST C,HREMPLOYDETAILS D
WHERE A.LEAVETYPE=B.LCODE AND C.HREMPLOYMASTID=D.HREMPLOYMASTID AND A.IDCARD=C.HREMPLOYMASTID
AND A.COMPCODE = :COMPCODE
UNION ALL
SELECT A.LCODE, A.LDESC,D.IDCARD,DD.FNAME,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END AVL,0 LT,
((12-TO_NUMBER(TO_CHAR(ADD_MONTHS((LAST_DAY(TO_DATE(D.DOJ))+1),-1),'mm')))*B.FRM1)+
CASE WHEN TO_NUMBER(TO_CHAR(D.DOJ,'dd'))<16 THEN B.FRM1 ELSE B.FRM2 END LCOUNT,C.BANDID PAYCAT FROM HRLEAVEMAST A
JOIN HRLEAVEDEPTDET B ON A.HRLEAVEMASTID = B.HRLEAVEMASTID
JOIN HRBANDMAST C ON C.HRBANDMASTID = A.PAYCAT
JOIN HREMPLOYDETAILS D ON D.IDACTIVE = 'YES' AND D.DOJ BETWEEN A.STDT AND A.ENDT
JOIN HREMPLOYMAST DD ON D.HREMPLOYMASTID = DD.HREMPLOYMASTID  
JOIN HRBANDMAST E ON D.BAND = E.HRBANDMASTID AND E.BANDID = C.BANDID  
JOIN GTDEPTDESGMAST F ON F.GTDEPTDESGMASTID = D.DEPTNAME AND ( F.MNAME = B.DEPT OR 'All' = B.DEPT)
JOIN GTCOMPMAST G ON G.GTCOMPMASTID = F.COMPCODE AND B.COMPCODE1 = G.COMPCODE AND DD.COMPCODE = F.COMPCODE  
WHERE B.COMPCODE1 = :COMPCODE AND B.FRM1 > 0
) WHERE 1=1
  ${LCODE ? 'AND LCODE = :LCODE' : ''}   -- âœ… LCODE filter added at outer WHERE
GROUP BY LCODE,LDESC,IDCARD,FNAME,PAYCAT
ORDER BY TO_NUMBER(IDCARD),LCODE`,

            // âœ… Bind params updated to include LCODE conditionally
            Idcard
                ? { FINYEAR: activeFinYear, COMPCODE, ID: Idcard, ...(LCODE && { LCODE }) }
                : { COMPCODE, ...(LCODE && { LCODE }) }
        );

        const transformedResult = result?.rows?.map(row => {
            const keyValuePair = {};
            result.metaData.forEach((col, index) => {
                keyValuePair[col.name] = row[index];
            });
            return keyValuePair;
        });

        console.log("LOAD", transformedResult);
        return res.json({ statusCode: 0, data: transformedResult });
    }
    catch (err) {
        logServiceError('LeaveService:get_lcode_leave_available', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        if(connection) await connection.close();
    }
}




export async function getDocId(req, res) {
    const COMPCODE=String(req?.headers?.compcode).toUpperCase()
    
        try {
            const result=await  prisma_Connector.leaveEntry.findFirst({
                orderBy: {
                  id: 'desc',
                },
                select: {
                  id: true,
                },where:{compCode:COMPCODE}
              });
            
            
            res.json({status:1,data:{count:Number(result?.id || 0)+1}}) 
        }
        catch (err) {
        logServiceError('LeaveService:getDocId', err, req);
           console.log(err);
           
        }
        
    }


export async function get_Current_Fin_Year(req, res) {
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
   SELECT A.GTFINANCIALYEARID "id",A.FINYR "label",A.FINYR "value"
FROM GTFINANCIALYEAR A
WHERE (A.CURRENTFINYR='T')
ORDER BY A.FINYR
     `)
        let resp = result.rows.map(po => ({
            finId: po[0], label: po[1], value: po[2]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('LeaveService:get_Current_Fin_Year', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}
export async function add_requestLeave(req, res) {
    const data = req?.body?.data;
    const PAYCAT = req?.body?.params?.PAYCAT;
    const approvalType = String(data?.approval || req?.body?.approval || 'HOD').toUpperCase();
    if (data && 'approval' in data) {
        delete data.approval;
    }

    const hodVal = data?.hod && String(data.hod).trim() !== '' && data.hod !== 'null' && data.hod !== 'undefined' && data.hod !== '0' ? String(data.hod).trim() : null;
    const hrVal = data?.hr && String(data.hr).trim() !== '' && data.hr !== 'null' && data.hr !== 'undefined' && data.hr !== '0' ? String(data.hr).trim() : null;

    if (approvalType === 'BOTH') {
        if (!hodVal && !hrVal) {
            return res.json({ 
                status: 0, 
                message: "Neither HOD nor HR is assigned to your profile in User Control. Dual approval requires both HOD and HR." 
            });
        }
        if (!hodVal) {
            return res.json({ 
                status: 0, 
                message: "Reporting HOD is not assigned to your profile in User Control. Dual approval requires an HOD." 
            });
        }
        if (!hrVal) {
            return res.json({ 
                status: 0, 
                message: "Reporting HR is not assigned to your profile in User Control. Dual approval requires an HR." 
            });
        }
    } else if (approvalType === 'HR') {
        if (!hrVal && !hodVal) {
            return res.json({ 
                status: 0, 
                message: "Reporting HR is not assigned to your profile. Please contact your administrator to assign an HR in User Control before submitting." 
            });
        }
    } else {
        if (!hodVal) {
            return res.json({ 
                status: 0, 
                message: "Reporting HOD is not assigned to your profile. Please contact your administrator to assign an HOD in User Control before submitting." 
            });
        }
    }

    if (!data?.userId || String(data.userId).trim() === '' || data.userId === 'null') {
        return res.json({ 
            status: 0, 
            message: "Employee ID is missing from your profile. Please log out and sign in again, or contact your administrator." 
        });
    }

    // Set effective hod so Prisma foreign key relation on LeaveEntry(hod) is satisfied
    if (!data.hod && hrVal) {
        data.hod = hrVal;
    }

    // Ensure assigned HOD and HR exist in the database to satisfy foreign key relations
    try {
        const hodIdStr = String(data.hod).trim();
        const hodUser = await prisma_Connector.user.findFirst({
            where: { idCard: hodIdStr }
        });
        if (!hodUser) {
            await prisma_Connector.user.create({
                data: {
                    userName: `hod_${hodIdStr}_${Date.now()}`,
                    idCard: hodIdStr,
                    level: 'hod',
                }
            });
        }
        if (hrVal && hrVal !== hodIdStr) {
            const hrUser = await prisma_Connector.user.findFirst({
                where: { idCard: hrVal }
            });
            if (!hrUser) {
                await prisma_Connector.user.create({
                    data: {
                        username: `hr_${hrVal}_${Date.now()}`,
                        Idcard: hrVal,
                        level: 'hr',
                    }
                });
            }
        }
    } catch (checkErr) {
        logServiceError('LeaveService:add_requestLeave', checkErr, req);
        console.warn("Leave HOD/HR user auto-ensure warning:", checkErr);
    }

    // Ensure current user exists in the database
    try {
        const userIdStr = String(data.userId).trim();
        const currentUser = await prisma_Connector.user.findFirst({
            where: { idCard: userIdStr }
        });
        if (!currentUser) {
            await prisma_Connector.user.create({
                data: {
                    userName: data.empName || data.userName || `emp_${userIdStr}_${Date.now()}`,
                    idCard: userIdStr,
                    level: 'user',
                }
            });
        }
    } catch (checkErr) {
        logServiceError('LeaveService:add_requestLeave', checkErr, req);
        console.warn("Leave user auto-ensure warning:", checkErr);
    }

    // Ensure createdBy and modified_By exist in User table
    try {
        const createdByStr = String(data.createdBy || data.userId).trim();
        if (createdByStr && createdByStr !== String(data.userId).trim()) {
            const cbUser = await prisma_Connector.user.findFirst({ where: { idCard: createdByStr } });
            if (!cbUser) {
                await prisma_Connector.user.create({
                    data: { userName: `user_${createdByStr}_${Date.now()}`, idCard: createdByStr, level: 'user' }
                });
            }
        }
        const modifiedByStr = String(data.modified_By || data.userId).trim();
        if (modifiedByStr && modifiedByStr !== createdByStr && modifiedByStr !== String(data.userId).trim()) {
            const mbUser = await prisma_Connector.user.findFirst({ where: { idCard: modifiedByStr } });
            if (!mbUser) {
                await prisma_Connector.user.create({
                    data: { userName: `user_${modifiedByStr}_${Date.now()}`, idCard: modifiedByStr, level: 'user' }
                });
            }
        }
    } catch (checkErr) {
        logServiceError('LeaveService:add_requestLeave', checkErr, req);
        console.warn("leave createdBy/modified_By auto-ensure warning:", checkErr);
    }

    // Ensure category exists in PermissionMaster to satisfy foreign key relations
    try {
        const catId = Number(data.category);
        if (catId) {
            const catExists = await prisma_Connector.permissionMaster.findFirst({ where: { id: catId } });
            if (!catExists) {
                const firstCat = await prisma_Connector.permissionMaster.findFirst();
                if (firstCat) {
                    data.category = firstCat.id;
                }
            }
        }
    } catch (catErr) {
        logServiceError('LeaveService:add_requestLeave', catErr, req);
        console.warn("leave category auto-ensure warning:", catErr);
    }

    let connection;
    try {
        connection = await getConnection(res);
    } catch (connErr) {
        logServiceError('LeaveService:add_requestLeave', connErr, req);
        console.error("Database connection failed:", connErr);
        return res.json({
            status: 0,
            message: "ERP database connection failed. Please ensure the organization server is reachable and try again.",
            error: connErr?.message || connErr
        });
    }

    try {
        let finYearVal = String(data?.finYear || data?.finyear || '').trim();
        if (!finYearVal) {
            finYearVal = (await fetchActiveFinYearFromDB()) || String(new Date().getFullYear());
        }
        const lTypeVal = data?.lType || data?.ltype || null;
        const flTypeVal = data?.flType || data?.fltype || null;
        const tlTypeVal = data?.tlType || data?.tltype || null;
        const empNameVal = data?.empName || data?.empname || '';
        const modifiedByVal = String(data?.modifiedBy || data?.modified_By || data?.createdBy || data?.userId || '').trim();
        const createdByVal = String(data?.createdBy || data?.userId || '').trim();
        const totalDaysVal = Number(data?.totalDays || 0);

        const tempDocid = `TEMP-${Date.now()}-${Math.random()}`;
        const initialResult = await prisma_Connector.leaveEntry.create({
            data: {
                docId: tempDocid,
                docDate: new Date(data.docDate),
                fromDate: new Date(data.fromDate),
                toDate: new Date(data.toDate),
                userId: String(data.userId).trim(),
                compCode: String(data.compCode).trim(),
                finYear: finYearVal,
                totalDays: totalDaysVal,
                reason: data.reason || '',
                createdBy: createdByVal,
                modifiedBy: modifiedByVal,
                hod: String(data.hod).trim(),
                hr: data.hr ? String(data.hr).trim() : null,
                mobile: data.mobile ? String(data.mobile) : null,
                lType: lTypeVal,
                flType: flTypeVal,
                tlType: tlTypeVal,
                empName: empNameVal,
                category: Number(data.category) || 1,
                approvalStatus: data.approvalStatus || 'pending',
                group: 'Leave',
            }
        });
        const paddedId = initialResult.id.toString().padStart(6, '0');
        const finalDocid = `${data.compCode}/LEV-${paddedId}`;
        const result = await prisma_Connector.leaveEntry.update({
            where: { id: initialResult.id },
            data: { docId: finalDocid }
        });
        var to = formatDateToOracle(data?.toDate || result?.toDate) || (data?.toDate ? moment(data.toDate).format('YYYY-MM-DD HH:mm:ss') : null);
        var from = formatDateToOracle(data?.fromDate || result?.fromDate) || (data?.fromDate ? moment(data.fromDate).format('YYYY-MM-DD HH:mm:ss') : null);
        var createOn = formatDateToOracle(result?.createdOn);
        var Modified = formatDateToOracle(result?.modifiedOn);

        var auvit_data = {
            CATNAME: PAYCAT || '',
            TLTYPE: tlTypeVal,
            FLTYPE: flTypeVal,
            TODATE: to,
            DOCID: result?.docId,
            APPROVALSTATUS: data?.approvalStatus || "pending",
            REASON: data?.reason || '',
            LEAVETYPE: lTypeVal,    
            FROMDATE: from,
            EMPNAME: empNameVal,
            IDCARD: data?.userId,
            COMPCODE: data?.compCode,
            FINYEAR: finYearVal,
            USERID: data?.userId,
            MODIFIED_BY: modifiedByVal,
            MODIFIED_ON: Modified,
            CREATED_BY: createdByVal,
            CREATED_ON: createOn,
            UNIQUE_ID_FIELD: result?.leaveId,
            IS_CANCELLED: (data?.isCancelled === true || data?.isCancelled === 'true' || data?.isCancelled === 1 || data?.isCancelled === '1') ? 1 : 0,
            HRLEAVEENTRYID: generateNumericId(),
        };

        if (result?.id) {
            const sql = `
                INSERT INTO HRLEAVEENTRY (
                    HRLEAVEENTRYID, CATNAME, TLTYPE, FLTYPE, TODATE, DOCID,
                    APPROVALSTATUS, REASON, LEAVETYPE, FROMDATE, EMPNAME,
                    IDCARD, COMPCODE, FINYEAR, USERID, MODIFIED_BY, MODIFIED_ON,
                    CREATED_BY, CREATED_ON, UNIQUE_ID_FIELD, IS_CANCELLED
                ) VALUES (
                    :HRLEAVEENTRYID, :CATNAME, :TLTYPE, :FLTYPE,
                    TO_DATE(:TODATE, 'YYYY-MM-DD HH24:MI:SS'), 
                    :DOCID, :APPROVALSTATUS, :REASON, :LEAVETYPE,
                    TO_DATE(:FROMDATE,'YYYY-MM-DD HH24:MI:SS'),
                    :EMPNAME, :IDCARD, :COMPCODE, :FINYEAR, :USERID,
                    :MODIFIED_BY, TO_DATE(:MODIFIED_ON, 'YYYY-MM-DD HH24:MI:SS'),
                    :CREATED_BY, TO_DATE(:CREATED_ON, 'YYYY-MM-DD HH24:MI:SS'),
                    :UNIQUE_ID_FIELD, :IS_CANCELLED
                )
            `;     
            const result_auvit = await connection.execute(sql, auvit_data); 
            if (result_auvit?.rowsAffected > 0) {
                await prisma_Connector?.leaveEntry?.update({ where: { docId: result?.docId }, data: { create: 1 } });
                return res.json({ status: 1, data: { ...result, count: result?.id } });
            } else {
                await prisma_Connector?.leaveEntry?.delete({ where: { id: result?.id } });
                return res.json({ status: 0, message: "Could not save leave record to ERP database. Please try again." });   
            }
        }   
    } catch (err) {
        logServiceError('LeaveService:add_requestLeave', err, req);
        console.error("add_requestLeave error:", err);
        let friendlyMsg = "Unable to save leave request. Please try again.";
        const errMsg = String(err?.message || err || '');
        if (err?.code === 'P2003' || errMsg.includes('LeaveHod') || errMsg.includes('hod')) {
            friendlyMsg = `The assigned HOD (ID: ${data?.hod || 'not found'}) is not registered in User Control. Please ask your administrator to register or reassign your HOD.`;
        } else if (err?.code === 'P2002' || errMsg.includes('docid')) {
            friendlyMsg = "A leave request with this document number already exists. Please refresh and try again.";
        } else if (errMsg.includes('leave_Category') || errMsg.includes('category')) {
            friendlyMsg = "The selected leave category is invalid. Please select another category.";
        } else if (errMsg.includes('ORA-') || errMsg.includes('NJS-')) {
            friendlyMsg = "ERP database error: " + (errMsg.split('\n')[0] || 'Oracle database error');
        } else if (err?.message) {
            friendlyMsg = err.message;
        }
        return res.json({ status: 0, message: friendlyMsg, error: errMsg });
    } finally {
        try {
            if (connection) {
                await connection?.commit();
                await connection.close();
            }
        } catch (closeErr) {
        logServiceError('LeaveService:add_requestLeave', closeErr, req);
            console.warn("Connection close warning:", closeErr);
        }
    }
}

export async function get__per(req, res) {
    const COMPCODE=String(req?.headers?.compcode).toUpperCase()
    const hod=req.query?.hod
    const id=req.query?.id
  
    console.log(id);
    
        try {
            const result=await  prisma_Connector.leaveEntry.findMany({where:hod ? {compCode:COMPCODE,OR:[{hod:hod},{hr:hod}]} : {compCode:COMPCODE,userId:id},include:{createdByUser:{select:{userName:true,idCard:true}},modifiedByUser:{select:{userName:true,idCard:true}}}});
            res.json({status:1,data:result.map(mapLeave)})
        }
        catch (err) {
        logServiceError('LeaveService:get__per', err, req);
           console.log(err);
        }
}



export async function get_Lcode(req, res) {
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
 select LCODE "label",LCODE "value"  from HRLeaveCodeMast
     `)
        let resp = result.rows.map(po => ({
            label: po[0], value: po[1]
        }))

        return res.json({ statusCode: 0, data: resp })
    }
    catch (err) {
        logServiceError('LeaveService:get_Lcode', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}

export async function InsertLeave(req, res) {
const feilds=req.query.feilds
const value=req.query.value
    const connection = await getConnection(res)
    try {
        const result = await connection.execute(`
       insert into MOBCOMPMAST(:feilds) values(:value)
     `,{feilds,value})
        return res.json({ statusCode: 0, data: JSON?.stringify(result)})
    }
    catch (err) {
        logServiceError('LeaveService:InsertLeave', err, req);
        console.error('Error retrieving data:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
    finally {
        await connection.close()
    }
}


 export async function requestLeave_Approval(req, res) {
        const  docid=req?.body?.docid
        const  p_app=req?.body?.approval
        const approvedBy=req?.body?.approvedBy
        const rejectBy=req?.body?.rejectBy
        const rejectRemark=req?.body?.rejectRemark || req?.body?.reject_reason || req?.body?.rejectReason || req?.body?.reason || ''
        const connection = await getConnection(res)
             try {
             let result;
             const baseData = { approvalStatus: p_app, approvedBy: approvedBy || '', rejectBy: rejectBy || '' };
             try {
                 if (p_app === 'rejected' && rejectRemark) {
                     result = await prisma_Connector.leaveEntry.update({
                         where: { docId: docid },
                         data: { ...baseData, rejectReason: rejectRemark }
                     });
                 } else {
                     result = await prisma_Connector.leaveEntry.update({
                         where: { docId: docid },
                         data: baseData
                     });
                 }
             } catch (prismaErr) {
                 result = await prisma_Connector.leaveEntry.update({
                     where: { docId: docid },
                     data: baseData
                 });
             }
                 if(result?.id){
                    //APPROVED_BY=:approvedBy,REJECTED_BY=:rejectBy
                    
                               let result_auvit;
                     try {
                         const sql = `update HRLEAVEENTRY set APPROVALSTATUS=:approvalStatus, APPROVED_BY=:approvedBy, REJECTED_BY=:rejectBy, REJECT_REASON=:rejectRemark where DOCID=:docid`;
                         result_auvit = await connection.execute(sql, {
                             approvalStatus: p_app,
                             docid,
                             approvedBy: approvedBy || null,
                             rejectBy: rejectBy || null,
                             rejectRemark: rejectRemark || null,
                         });
                     } catch (err1) {
                         try {
                             const sql2 = `update HRLEAVEENTRY set APPROVALSTATUS=:approvalStatus, APPROVED_BY=:approvedBy, REJECTED_BY=:rejectBy, REMARKS=:rejectRemark where DOCID=:docid`;
                             result_auvit = await connection.execute(sql2, {
                                 approvalStatus: p_app,
                                 docid,
                                 approvedBy: approvedBy || null,
                                 rejectBy: rejectBy || null,
                                 rejectRemark: rejectRemark || null,
                             });
                         } catch (err2) {
                             const fallbackSql = `update HRLEAVEENTRY set APPROVALSTATUS=:approvalStatus where DOCID=:docid`;
                             result_auvit = await connection.execute(fallbackSql, { approvalStatus: p_app, docid });
                         }
                     }     

          if (result_auvit?.rowsAffected > 0) {
              var levaeaupdate = await prisma_Connector?.leaveEntry?.update({ where: { docId: result?.docId }, data: { update: 1 } });

    

           if(levaeaupdate?.id)
                return  res.json({status:1,data:{...result, rejectReason: rejectRemark, reject_reason: rejectRemark, rejectRemark}}) 
            else
                 return  res.json({status:0,data:{}})
               
              
            }else{


            
                res.json({status:0,message:"Failed to Request !"})   
            }

                    
                //  const up_result=await  prisma_Connector.permissionDocID.updateMany({data:{count:Number(count)+1}})
                // if(up_result?.count){

                     
                // }else{
                //     prisma_Connector?.permissionEntry?.delete({where:{userId:result?.userId}}) 
                //     res.json({status:0,data:{}}) 
                //  }else{
                //     return  res.json({status:0,data:{}})
                //  }
 
                 }
                 
                
             }
             catch (err) {
        logServiceError('LeaveService:requestLeave_Approval', err, req);
                console.log(err);
                
             }finally{
                connection?.commit()
                connection?.close()
             }
             
         }

// â”€â”€ Standard Function Aliases â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const getLeaveEntries = get__per;
export const getLeaveDocId = getDocId;
export const getCurrentFinYear = get_Current_Fin_Year;
export const getLeaveCodes = get_Lcode;
export const getLeaveAvailability = get_leave_available;
export const getLcodeLeaveAvailability = get_lcode_leave_available;
export const submitLeaveRequest = add_requestLeave;
export const approveLeaveRequest = requestLeave_Approval;
export const insertLeaveToOracle = InsertLeave;
export const getLeavesFromOracle = getLeaves;




