<?php
include('../connection.php');

if(isset($_REQUEST['zonecountry']))
{

      
	  
  $name=$_REQUEST['id2'];  
  $zon=$_REQUEST['id'];
  
             $requry="select * from t_rate_details where f_venid ='$name' AND f_rateby='Zone'";
			 $resql=mysql_query($requry);
			 $rerws=mysql_fetch_array($resql);			
			 $fiid= $rerws['f_rateid'];
  
             $zrequry="select * from t_zone_details where f_rateid ='$fiid' AND f_zone='$zon'";
			 $zresql=mysql_query($zrequry);
			 $zrerws=mysql_fetch_array($zresql);			
			 $zfiid= $zrerws['f_zoid'];
  
  $addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{
       $incr_id="select * from t_idgen where f_name ='t_zone_country'";

	   $sql_id=mysql_query($incr_id);

	   $row_id=mysql_fetch_array($sql_id);

	   $gen_id1=$row_id['f_id'];	

	   $auto_id=$gen_id1+1;	
	  
	  

	 $itemsql="insert into t_zone_country values('$auto_id','$zfiid','".$_POST['coun_'.$i]."','Active')";

	 $itemqry=mysql_query($itemsql);

	

		if($itemqry)

			{
				mysql_query("update t_idgen set f_id='$auto_id' where f_name ='t_zone_country'");	

			}
	}


     
}


?>