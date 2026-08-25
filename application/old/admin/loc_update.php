<?php 
header ("Content-type:text/xml");
include("connection.php");

$s_id=$_GET['id'];
	
if($s_id!=" ")
{
		$qury="select * from t_state where f_coun_id='$s_id'";
		//echo $qury;
		$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>". $rws['f_state_id']. "</id>";
					echo "<name>".$rws['f_state_name']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}


?>