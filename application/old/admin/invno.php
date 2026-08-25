<?php 
@header ("Content-type:text/xml");
include("../connection.php");
        $id=$_GET['vid'];
	
	     $qury1="select * from t_invoice where f_invno ='$id'";
	     $sql1=mysql_query($qury1);
		   $rws1=mysql_fetch_array($sql1);
	       
			
			      echo $rws1['f_grtotal'];		  
	  		 
				
?>