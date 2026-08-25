<?php 
header ("Content-type:text/xml");
include("../connection.php");

$s_id=$_GET['id'];
	
if($s_id!=" ")
{
		$qury="select * from t_destination where f_vendor_id='$s_id'";
		//echo $qury;
		$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>". $rws['f_did']. "</id>";
					echo "<name>".$rws['f_de_place']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}


?>