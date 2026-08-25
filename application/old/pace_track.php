<?php  
		//phpinfo();  //to generate the php.ini file
		$UserId = "5000540";
		$Password = "5000540";
		$AWBNo = "5000000001"; // exist
		$client = new SoapClient('http://api1.paceexp.com/paceexpressapi.asmx?WSDL', array('trace' => true) );
		try {
			$result = $client->Tracking(array("UserId" => $UserId,  "Password" => $Password, "AWBNo" => $AWBNo))->TrackingResult;
		} catch (SoapFault $fault) {
			die('Error : ' . $fault->faultstring);
		}
		$len  = 0;
		echo '<h1>Tracking Details</h1>'; 
		echo '<table border="1">';
		
		foreach($result->Shipments as $HAWBData)
		{
			$len =  strlen($HAWBData->AWBNo); 

			if($len > 20 ) //for the awb not exist
			{ 
				echo '<tr><th align="left">AWBNo</th><th>&nbsp;</th><th align="left">'. $HAWBData->AWBNo .'</th></tr>';
			}else //for the awb  exist
			{
				echo '<tr><th align="left">AWBNo</th><th>&nbsp;</th><th align="left">'. $HAWBData->AWBNo .'</th></tr>';
				echo '<tr><th align="left">Origin</th><th>&nbsp;</th><th align="left">'. $HAWBData->Origin .'</th></tr>';
				echo '<tr><th align="left">Booking Date</th><th>&nbsp;</th><th align="left">'. $HAWBData->ShipDate .'</th></tr>';
				echo '<tr><th align="left">Consignee Name</th><th>&nbsp;</th><th align="left">'. $HAWBData->ConsigneeName .'</th></tr>';
				echo '<tr><th align="left">Destination</th><th>&nbsp;</th><th align="left">'. $HAWBData->Destination .'</th></tr>';
				echo '<tr><th align="left">Status</th><th>&nbsp;</th><th align="left">'. $HAWBData->Status .'</th></tr>';
				echo '<tr><th align="left">Delivery Date</th><th>&nbsp;</th><th align="left">'. $HAWBData->DeliveryDate .'</th></tr>';
				echo '<tr><th align="left">Receiver Name</th><th>&nbsp;</th><th align="left">'. $HAWBData->RecieverName .'</th></tr>';
			}
			
		}
		echo '</table>';
		//if awb exist
		if($len < 20 ){
			echo '<h1>Progress Details</h1>'; 
			echo '<table border="1">';
			echo '<tr><th>Action Date</th><th>Action Time</th><th>Location</th><th>Time</th></tr>';
			
			foreach($HAWBData->TrackPoints->HAWBHistory as $history)
			{
				//for ($i = 0; $i < sizeof($HAWBHistory); $i++) {
					echo '<tr><td>'.$history->ActionDate.'</td><td>'.$history->ActionTime.'</td><td>'.$history->Location.'</td><td>'.$history->EventDescription.'</td></tr>';
				//} 
				//print_r(array_values($HAWBHistory));
			}
			
			echo '</table>';
		}
		
				
		/*print soap  request & response in xml format		
		function printRequestResponse($client){
		echo '<h2>Request</h2>' . "\n";
		echo '<pre>' . htmlspecialchars($client->__getLastRequest()). '</pre>';  
		echo "\n";
	   
		echo '<h2>Response</h2>'. "\n";
		echo '<pre>' . htmlspecialchars($client->__getLastResponse()). '</pre>';
		echo "\n";
		}
		printRequestResponse($client);
		
		//print  response in json format		
		echo '<h2>JSon Response</h2>' . "\n";
		echo json_encode($result);
		*/
?>

