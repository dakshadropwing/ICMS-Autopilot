<?php 
@header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];
 $idd=$id;
 $vid=$_GET['vid'];
 if($idd=="Zone")
{
	
             $requry="select * from t_rate_details where f_venid ='$vid' AND f_rateby='$id'";
			$resql=mysql_query($requry);
			$rerws=mysql_fetch_array($resql);
			
			 $fiid= $rerws['f_rateid'];
 
 
 	 $qury="select * from t_zone_details where f_rateid='$fiid'";
		//echo $qury;
		$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>". $rws['f_zoid']. "</id>";
					echo "<name>".$rws['f_zone']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}
 elseif($idd=="Special")
{
	
              $erequry="select * from t_rate_details where f_venid ='$vid' AND f_rateby='$id'";
			  $eresql=mysql_query($erequry);
			  $ererws=mysql_fetch_array($eresql);
			
			  $efiid= $ererws['f_rateid'];
 
 
 	    $equry="select * from t_country where f_rateid='$efiid'";
		//echo $qury;
		$esql=mysql_query($equry);
		
		echo "<fields>";
				while($erws=mysql_fetch_array($esql))
				{
					echo "<entry>";
					echo "<id>". $erws['f_counid']. "</id>";
					echo "<name>".$erws['f_country']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}


?>