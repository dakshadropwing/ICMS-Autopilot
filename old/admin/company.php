<?php 
@header("Content-type:text/xml");
include("../connection.php");
        $id=$_GET['id'];
		

        if($id!="")
         {
		echo $qury="select * from t_cust_details where f_comp_name='$id'";
		//echo $qury;
		$sql=mysql_query($qury);
		
		echo "<fields>";
				while($rws=mysql_fetch_array($sql))
				{
					echo "<entry>";
					echo "<id>".$rws['f_cust_id']."</id>";
					echo "<name>".$rws['f_cust_name']."</name>";
					echo "</entry>";	  
				}
		echo "</fields>";
}
					 
				
?>