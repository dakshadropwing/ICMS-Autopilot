<?php	
$soapClient = new SoapClient('dhl.wsdl');
$serverName = "210.18.142.4,7000"; 
$uid = "sa";   
$pwd = "Test123";  
$databaseName = "UWWC1819"; 

$connectionInfo = array( "UID"=>$uid,                            
                         "PWD"=>$pwd,                            
                         "Database"=>$databaseName); 

$conn = sqlsrv_connect( $serverName, $connectionInfo);  
$tsql = "SELECT awb_no FROM obooking_head where dsts1 <> 'Delivered' and brand_name = 'DHL'";  
$stmt = sqlsrv_query( $conn, $tsql);

while( $row = sqlsrv_fetch_array( $stmt, SQLSRV_FETCH_NUMERIC))  
{
	$params = $row[0];
	echo "Awb No : ".$row[0]." - ";
	
	try {
		$auth_call = $soapClient->PostTracking(array('awbnumber'=>$params));
		$result = $auth_call->PostTrackingResult;
		echo $result."<br>";
		} 
	catch (SoapFault $fault) 
	{
		die('Error : ' . $fault->faultstring);
	}
}
sqlsrv_close( $conn);  

?>