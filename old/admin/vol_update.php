<?php 
header ("Content-type:text/xml");
include("../connection.php");

			$cat_id=$_GET['id'];
			$qury="select * from t_volume where f_volum='$cat_id'";
			$sql=mysql_query($qury);
			$rws=mysql_fetch_array($sql);
			
			echo $rws['f_volum'];
			
			
			
?>