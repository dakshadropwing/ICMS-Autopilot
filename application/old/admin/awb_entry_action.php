<?php
include('../connection.php');
if(isset($_POST['awb_submit']))
{

$vname = $_POST['scompany'];
$dplace = $_POST['vname'];
$dat=date("d-m-Y");


 $addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{

	  $incr_id="select * from t_idgen where f_name ='t_booklet'";

	  $sql_id=mysql_query($incr_id);

	  $row_id=mysql_fetch_array($sql_id);

	  $gen_id1=$row_id['f_id'];	

	 

	  $auto_id=$gen_id1+1;	

	 $item_sql="insert into t_booklet values('$auto_id','$vname','$dplace','".$_POST['awb_'.$i]."','active','$dat')";

	 $item_qry=mysql_query($item_sql) or die(mysql_error());

	

		if($item_qry)

			{
				mysql_query("update t_idgen set f_id='$auto_id' where f_name ='t_booklet'");	

			}
	}


}




?>