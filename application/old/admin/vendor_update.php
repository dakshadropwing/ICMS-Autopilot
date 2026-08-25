<?php 
header ("Content-type:text/xml");
include("../connection.php");

$type=$_GET['type'];
$id=$_GET['id'];

if($id!="" && $type=="vendor")
{
		$qury="select * from t_vendor_details where f_vendor_id='$id'";
		//echo $qury;
		$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>". $rws['f_vendor_id']. "</id>";
					echo "<name>".$rws['f_fuel']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}


?>