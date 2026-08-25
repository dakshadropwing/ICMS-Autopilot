<?php 
header ("Content-type:text/xml");
include("../connection.php");

$type=$_GET['type'];
$id=$_GET['id'];

if($id!="" && $type=="dis")
{
		$qury="select * from t_agree_details where f_vendor_name='$id'";
		
		$sql=mysql_query($qury);
		$rws=mysql_fetch_array($sql);
		
					
					echo $rws['f_discount'];
					  
				
}


?>