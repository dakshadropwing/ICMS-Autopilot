<?php 
header ("Content-type:text/xml");
include("../connection.php");
        $id=$_GET['id'];
		
        
	     $qry1="Select * from t_vendor_details where  f_vendor_id='$id'" ;
		 $sql=mysql_query($qry1);
		 $rws=mysql_fetch_array($sql);
	    echo $agid=$rws['f_fuel'];
		
	 
				
?>