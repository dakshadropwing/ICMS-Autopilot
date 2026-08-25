<?php 
@header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];

 $vid=$_GET['vid'];
 
	/*
				$requry="select * from t_rate_details where f_venid ='$vid' AND f_rateby='$id'";
				$resql=mysql_query($requry);
				$rerws=mysql_fetch_array($resql);
				
				$fiid= $rerws['f_rateid'];
				
				
				$zoqury="select * from t_zone_details where f_rateid='$fiid' AND f_zone='$id'";
				$zosql=mysql_query($zoqury);
				$zorw=mysql_fetch_array($zosql)
				$zoo= $zorw['f_zoid'];*/
				
				$qury="select * from t_zone_country where f_zoneid='$id' ";
				$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>". $rws['f_conid']. "</id>";
					echo "<name>".$rws['f_zocountry']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";


?>