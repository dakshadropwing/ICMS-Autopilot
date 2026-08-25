<?php 
header ("Content-type:text/xml");
include("../connection.php");

$c_type=$_GET['type'];
$cat_id=$_GET['id'];


if($cat_id!="" && $c_type=="dest")
{
		$qury="select * from t_destination where f_vendor_id='$cat_id'";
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

if($cat_id!="" && $c_type=="weit")
{
		$qury2="select * from t_weight where f_did='$cat_id'";
		
		$sql2=mysql_query($qury2);
		
		echo "<fields>";
				while($rws2=mysql_fetch_array($sql2))
				{
					echo "<entry>";
					echo "<id>". $rws2['f_wid']. "</id>";
					echo "<name>".$rws2['f_weight']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}

?>