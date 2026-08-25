<?php 
header ("Content-type:text/xml");
include("../connection.php");

$type=$_GET['type'];
 $id=$_GET['id'];

if($id!="" && $type=="vendor")
{
		 $qury="select at.*,ag.* from t_vendor_details AS at LEFT JOIN t_agree_details AS ag ON at.f_vendor_id=ag.f_vendor_name where at.f_vendor_id='$id'";
		
		$sql=mysql_query($qury);
		$rws=mysql_fetch_array($sql);
		
					
					echo $rws['f_fuel'];
					echo "-";
					echo $rws['f_discount'];  
				
}



?>