<?php 
@header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];
 
        
		 $qury="select cr.*,cu.* from t_payment As cr LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=cr.f_compname where f_awbno='$id'";
		
		$sql=mysql_query($qury);
		$rws=mysql_fetch_array($sql);
		
					
					echo $rws['f_comp_name'];
					echo "-";
					echo $rws['f_orgamount'];  
				    echo "-";
					echo $rws['f_extra']; 
					echo "-";
					echo $rws['f_balance'];
				
 


?>