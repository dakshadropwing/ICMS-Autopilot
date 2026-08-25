<?php 
header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];

if($id!="")
{


        $qry="select * from t_idgen where f_id='$t_tax'";		
		$sq=mysql_query($qry);
		$rw=mysql_fetch_array($sq);		
					
		$idd=$rw['f_id'];
					
					
		 $qury="select * from t_tax_details where f_tax_id='$idd'";
		
		$sql=mysql_query($qury);
		$rws=mysql_fetch_array($sql);
		
					
					echo $rws['f_percent'];
					
				
}



?>