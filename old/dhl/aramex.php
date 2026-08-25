<?php	
$soapClient = new SoapClient('aramex.wsdl');
$serverName = "210.18.142.4,7000"; 
$uid = "sa";   
$pwd = "Test123";  
$databaseName = "UWWC1819"; 

$connectionInfo = array( "UID"=>$uid,                            
                         "PWD"=>$pwd,                            
                         "Database"=>$databaseName); 

$conn = sqlsrv_connect( $serverName, $connectionInfo);  
$tsql = "SELECT awb_no FROM obooking_head where dsts1 <> 'Delivered' and brand_name = 'Aramex'";  
$stmt = sqlsrv_query( $conn, $tsql);   

while( $row = sqlsrv_fetch_array( $stmt, SQLSRV_FETCH_NUMERIC))  
{
	$params = array(
		'ClientInfo'  			=> array(
									'AccountCountryCode'	=> 'IN',
									'AccountEntity'		 	=> 'MAA',
									'AccountNumber'		 	=> '60001239',
									'AccountPin'		 	=> '442532',
									'UserName'			 	=> 'uniexmaa@gmail.com',
									'Password'			 	=> 'Amx06uniex.,',
									'Version'			 	=> 'v1.0'
								),

		'Shipments'				=> array(
									$row[0],
								)
	);
	
	try {
		$auth_call = $soapClient->TrackShipments($params);
		foreach($auth_call->TrackingResults as $result)
		{
			
			foreach($result->Value->TrackingResult as $key => $val)
			{
				if ($key == 0 )
				{
					if ($val->UpdateDescription == 'Delivered' or $val->UpdateDescription == 'Deliveried' )
					{
						$str = "update obooking_head set dsts1 = '".$val->UpdateDescription."' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);   
						$rtn = sqlsrv_execute($prp);
						if(	sqlsrv_execute($prp))
						{
							echo "AWB No = ".$val->WaybillNumber."-".$val->UpdateDescription."<br>";
						}

						$str = "update obooking_head set dsts2 = '".$val->Comments."' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);   
						if(	sqlsrv_execute($prp))
						{
							echo $val->Comments."<br>";
						}

						$str = "update obooking_head set dsts3 = '".$val->UpdateDateTime."' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);
						if(	sqlsrv_execute($prp))
						{
							echo $val->UpdateDateTime."</br><br>";
						}
					}
					else
					{	
						$str = "update obooking_head set dsts1 = 'In Transit' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);   
						$rtn = sqlsrv_execute($prp);
						if(	sqlsrv_execute($prp))
						{
							echo "AWB No = ".$val->WaybillNumber." - In Transit<br>";
						}

						$str = "update obooking_head set dsts2 = '".$val->UpdateDescription."' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);   
						if(	sqlsrv_execute($prp))
						{
							echo $val->UpdateDescription."-".$val->Comments."<br>";
						}

						$str = "update obooking_head set dsts3 = '".$val->UpdateDateTime."' where awb_no = '".$val->WaybillNumber."'";
						$prp = sqlsrv_prepare( $conn, $str);
						if(	sqlsrv_execute($prp))
						{
							echo $val->UpdateDateTime."</br><br>";
						}
					}
				}
			}
		}
		} 
	catch (SoapFault $fault) 
	{
		die('Error : ' . $fault->faultstring);
	}
}
sqlsrv_free_stmt($stmt);  
sqlsrv_close( $conn);  

?>