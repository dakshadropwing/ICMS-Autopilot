<?php 
header ("Content-type:text/xml");
include("../connection.php");

		   $vid=$_GET['vid'];
		
		
		
			
		     $se="select * from t_ship_details where f_awb_no='$vid'";
			$reu=mysql_query($se);
			$bus=mysql_fetch_array($reu);
			
			
			   echo $bus['f_total_amount'];
			
									  
		      
		  
		
		  
?>