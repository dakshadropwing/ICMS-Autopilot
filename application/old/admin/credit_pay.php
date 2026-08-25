<?php 
@header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];
 
        
		 $qury="select cr.*,cu.* from t_cqpayment As cr LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=cr.f_comname where f_invno='$id'";
		
		$sql=mysql_query($qury);
		$rws=mysql_fetch_array($sql);
		
					
					echo $rws['f_comp_name'];
					echo "-";
					echo $rws['f_orgtotal'];  
				    echo "-";
					echo $rws['f_extraam']; 
					echo "-";
					echo $rws['f_balance']; 
				
 


?>