<?php
     include("connection.php");

	 $Number= $_REQUEST['trackingno'];
	    
		$execute="select * from t_transac_details where f_awb_no='$Number' AND f_tran_status='Delivered'";

		$serexe=mysql_query($execute);

		$proo = mysql_fetch_array($serexe);						

		$dsign=$proo['f_sign_by'];

		$dtime=$proo['f_time'];

		$ddat=$proo['f_indate'];

		

		$exe="select sh.*,tr.* from t_ship_details AS sh LEFT JOIN t_transac_details AS tr ON sh.f_awb_no=tr.f_awb_no  where sh.f_awb_no='$Number' ";

		$ser=mysql_query($exe);
		if(mysql_num_rows($ser)){

		$pr = mysql_fetch_array($ser);						

		$ano=$pr['f_awb_no'];

		$bookdat=$pr['f_booking_date'];

		$bk = explode("-", $bookdat);
		

		$bkdat=$bk['2'].'-'.$bk['1'].'-'.$bk['0'];

		$orgi=$pr['f_origin'];

		$deti=$pr['f_destination'];

		$dd=$pr['f_indate'];		

		$fnum=$pr['f_fwd_no'];

		$fsi=$pr['f_site'];

		$ra=$pr['f_rateby'];





	if($ra=="Zone")

	{

	

		$sel = "select * from t_zone_country where f_conid='$deti'";

		$fet = mysql_query($sel);

		$fetc = mysql_fetch_array($fet);

		$sr=$fetc['f_zocountry'];

	

	}

	elseif($ra=="Special")

	{

	

		$sel1 = "select * from t_country where f_counid='$deti'";

		$fet1 = mysql_query($sel1);

		$fetc1 = mysql_fetch_array($fet1); 

		$sr=$fetc1['f_country']; 

	} 

	echo  ' <div class="box1 info" style="float:left; margin-top:0px; margin-bottom:4px; background-color:#6591D3;">
   <ul>
     <li>Airway No:'. $ano.'  </li>
    <li>Destination:'. $sr.'   </li>
    <li>Delivery Time:'. $dtime.'  </li>
    
   </ul>  
   </div> 
    <div class="box1 info" style="float:left;margin-top:0px; margin-bottom:4px; background-color:#6591D3;">
   <ul>
     <li>Shipped On:'.  $bkdat.'  </li>
    <li>Delivary Date:'. $ddat.'   </li>
    <li>Forwading No: '. $fnum .' </li>
    
   </ul>  
   </div> 
    <div class="box1 info" style="float:left; margin-top:0px; margin-bottom:4px; background-color:#6591D3;">
   <ul>
     <li>Origin: '. $orgi.' </li>
    <li>Signed By:'. $dsign.'</li>
    <li>Forwarding site:'. $fsi.'</li>
    
   </ul>  
   </div>';
   }
  
 

				$sqry="select * from t_transac_details where f_awb_no='$Number'";

				$req=mysql_query($sqry);
				echo ' <div class="report" style="background-color:#A5D8B3; margin-bottom:16px;" >
    
    <h2>Report Details</h2>
   
    <!--<li>Date:</li>
     <li>Time:</li>
     <li>Location:</li>
    <li>Status:</li>
    <li>Signed by:</li>-->
    
   <table class="track_info">
   <thead>
			<tr style="font-weight:bold">
 				 <th>Date</th>
 				 <th>Time</th>		
				 <th>Location</th>
 				 <th>Status</th> <th>Signed by</th>
  
  			</tr>
			</thead>
			<tbody id="report">';

				while($rq = mysql_fetch_array($req))

				{			
  

 
            echo '<tr>
  					<td>'.$rq['f_indate'].'</td>
 					<td>'.$rq['f_time'].'</td>		
 					<td>'.$rq['f_location'].'</td>
  					<td>'.$rq['f_tran_status'].'</td>
  					<td>'.$rq['f_sign_by'].'</td>
  
				</tr>';
			
				}
				echo ' </tbody>
			   </table>
			   </div>';

			?>
